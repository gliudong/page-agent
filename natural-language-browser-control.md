# 通过自然语言控制 LLM 操作浏览器的技术方案

## 概述

本方案实现了一个闭环系统：**自然语言 → LLM 推理 → 工具调用 → DOM 操作 → 页面状态反馈 → LLM 继续推理**。核心是将浏览器页面转化为 LLM 可理解的文本表示，并通过结构化的工具调用协议让 LLM 精确操控页面元素。

## 整体架构

```
┌─────────────────────────────────────────────────────────┐
│                    用户自然语言指令                         │
│              "搜索策略 ID ss-policy-xxx"                  │
└──────────────────────┬──────────────────────────────────┘
                       ▼
┌─────────────────────────────────────────────────────────┐
│              PageAgentCore.execute()                      │
│                  while(true) 循环                         │
│                                                          │
│  ┌──────────┐   ┌──────────┐   ┌──────────┐            │
│  │ Observe  │──▶│  Think   │──▶│   Act    │──┐         │
│  │ 观察页面  │   │ LLM推理  │   │ 执行工具  │  │         │
│  └──────────┘   └──────────┘   └──────────┘  │         │
│       ▲                                       │         │
│       └───────────────────────────────────────┘         │
│                   反馈循环                                │
└─────────────────────────────────────────────────────────┘
       │                │                │
       ▼                ▼                ▼
┌────────────┐  ┌────────────┐  ┌────────────────┐
│ PageCtrl   │  │    LLM     │  │  MacroTool     │
│ DOM 操作   │  │  推理引擎   │  │ 统一工具协议    │
└────────────┘  └────────────┘  └────────────────┘
```

### 详细数据流：从自然语言到 DOM 操作

```
User Task (自然语言)
  │
  ▼
PageAgent.execute(task)                      // packages/page-agent
  │
  ▼
PageAgentCore.execute()                      // packages/core
  │
  ├─ while(true) 循环 ──────────────────────────────────────┐
  │                                                          │
  │ ① Observe: pageController.getBrowserState()              │
  │    ├─ dom.getFlatTree(config)          // DOM → FlatDomTree
  │    ├─ dom.flatTreeToString()           // FlatDomTree → 文本
  │    ├─ getPageInfo()                    // 视口/页面尺寸
  │    └─ BrowserState { url, title, header, content, footer }
  │                                                          │
  │ ② Think: #assembleUserPrompt()                           │
  │    └─ <instructions> + <agent_state> + <agent_history> + <browser_state>
  │    └─ LLM.invoke(messages, macroTool)                    │
  │       ├─ OpenAIClient.invoke()          // OpenAI 协议请求
  │       │   ├─ zodToOpenAITool()          // Zod → OpenAI 函数格式
  │       │   └─ modelPatch()               // 按模型修补参数
  │       ├─ normalizeResponse()            // autoFixer 修复格式
  │       └─ validateAction()               // Zod schema 验证
  │                                                          │
  │ ③ Act: tools.get(name).execute(params)                   │
  │    └─ PageController.clickElement(index)                 │
  │       ├─ getElementByIndex(selectorMap, index)            │
  │       ├─ scrollIntoViewIfNeeded()                        │
  │       └─ W3C 事件序列 → click                             │
  │                                                          │
  │ ④ emit: statuschange / historychange / activity          │
  │                                                          │
  │ ⑤ check: actionName === 'done' → 退出循环                 │
  │    step++ → 回到 ①                                        │
  └──────────────────────────────────────────────────────────┘
```

## 四大核心技术

### 1. DOM 文本化：将浏览器页面变成 LLM 能读的文本

**问题**: LLM 只能处理文本，无法直接"看到"网页。

**方案**: 将实时 DOM 树转化为带索引的简化文本。

**实现路径** (`page-controller/src/dom/`):

```
Live DOM
  → buildDomTree()          遍历 DOM，识别可交互元素
  → isInteractiveElement()  检测点击/输入/滚动目标
  → highlightIndex++        给每个可交互元素分配数字索引
  → flatTreeToString()      格式化为 [index]<tag attr>text</>
  → BrowserState            最终输出给 LLM
```

**元素识别规则**:
- 交互光标 (pointer, move, text, grab)
- 交互标签 (a, button, input, select, textarea)
- 交互 ARIA role (button, link, menuitem, checkbox)
- 绑定了 click/mousedown 等事件的元素
- 可滚动容器

**DomConfig 可配置项** (`page-controller/src/dom/index.ts`):

| 配置 | 说明 |
|------|------|
| `viewportExpansion` | `-1` = 全页面（默认），`0` = 仅视口，正数 = 扩展像素 |
| `interactiveBlacklist` | 排除特定元素不被标记为可交互 |
| `interactiveWhitelist` | 强制包含特定元素 |
| `includeAttributes` | 在文本输出中自定义附加属性 |
| `keepSemanticTags` | 保留语义标签（nav, menu, header, footer, aside, dialog），即使不可交互 |

**新增元素标记**: 首次出现的元素前会加 `*[index]` 前缀（如 `*[42]<div>...`），帮助 LLM 感知页面变化。内部通过 `WeakMap` 缓存已见元素实现。

**可滚动容器标记**: 可滚动元素会附加 `data-scrollable` 属性及四向滚动位置（left/top/right/bottom），供 LLM 精确判断滚动目标。

**输出示例**:
```
[0]<button type=button />
[1]<a href="/list">策略列表</>
[2]<div >在此处指定搜索条件进行联合搜索>
[3]<button />
...
[42]<input type=text />
```

LLM 通过 `[index]` 编号精确引用元素，如 "点击元素 [3]"。

### 2. MacroTool 协议：结构化的反思-行动模式

**问题**: 需要约束 LLM 输出格式，确保每步都有明确的动作，同时保留推理能力。

**方案**: 将所有工具合并为一个 `AgentOutput` MacroTool，强制 LLM 每步必须调用。

**Schema 结构** (`PageAgentCore.ts:370-376`):

```typescript
{
  evaluation_previous_goal: string  // 对上一步结果的评价
  memory: string                    // 记忆/进度跟踪
  next_goal: string                 // 下一步目标
  action: {                         // 具体动作（从工具列表中选择）
    click_element_by_index: { index: number }
    | input_text: { index: number, text: string }
    | scroll: { down: boolean, num_pages: number }
    | done: { text: string, success: boolean }
    | wait: { seconds: number (1-10) }
    | ask_user: { question: string }
    | select_dropdown_option: { index: number, text: string }
    | scroll_horizontally: { right: boolean, pixels: number, index?: number }
    | execute_javascript: { script: string }
  }
}
```

**关键设计**:
- `action` 字段是所有工具参数的 union type，LLM 只能选择已注册的工具
- `evaluation_previous_goal` + `memory` 构成反思机制，让 LLM 感知失败并调整策略
- Zod schema 验证确保输出格式正确

**工具注册机制**:

通过 `customTools` 配置可以自定义工具集：
- **添加/覆盖工具**: 提供 `tool()` 工厂创建的 `PageAgentTool`，Zod schema + `execute` 方法绑定到 agent 实例
- **移除内置工具**: 将工具名对应值设为 `null`（如 `{ ask_user: null }` 禁用询问用户）
- **实验性工具**: `execute_javascript` 需 `experimentalScriptExecutionTool: true` 才可用，默认移除

**实际日志示例**:
```
✅: 上次尝试在元素 [2] 输入文本失败，因为它是 div 不是输入框
💾: 多次尝试在元素 [2] 和 [3] 输入失败，元素 [42] 可能是分页选择器
🎯: 点击元素 [3] 按钮来展开或激活搜索输入框
```

### 3. System Prompt 工程：精确控制 LLM 行为

**文件**: `core/src/prompts/system_prompt.md`

**核心约束**:
- 只能通过 `[index]` 与元素交互，禁止幻觉操作
- 同一动作不重复超过 3 次（除非条件变化）
- 跟踪任务进度，步骤不足时考虑收尾
- 失败时切换策略而非重复失败操作
- `done` 工具必须报告成功/失败和结果

**Prompt 组装** (`#assembleUserPrompt()`, L553-621):

```xml
<instructions>           ← 系统指令 + 页面特定指令 + llms.txt
<agent_state>            ← 用户任务 + 当前步骤/总步数
<agent_history>          ← 历史步骤（每步含评价/记忆/目标/结果）
<browser_state>          ← 当前页面简化 HTML + URL + 滚动信息
```

历史按步记录，每步包含完整的 reflection + action result，让 LLM 能回溯推理链。

**语言支持**: 系统提示包含 `Default working language: **English**` 占位符，通过 `config.language` (`'en-US'` | `'zh-CN'`) 运行时替换为英文或中文，控制 LLM 输出语言。

**浏览器状态标记**: 首次出现的元素在 `<browser_state>` 中以 `*[index]` 标记，帮助 LLM 聚焦页面变化。可滚动元素携带 `data-scrollable` 属性及滚动位置数据。

### 4. AutoFixer：兼容不同 LLM 的响应修复

**问题**: 不同模型（GPT/Claude/Qwen/Gemini）返回的 tool_call 格式不一致。

**方案**: `normalizeResponse()` (`core/src/utils/autoFixer.ts`) 在解析前统一修复格式。

**修复场景**:
- 模型返回 action 名作为 tool_call name（应为 `AgentOutput`）
- 模型把 JSON 放在 content 里而非 tool_calls
- 嵌套 JSON 字符串（双重转义）
- 单字段工具参数简写 `{"click_element_by_index": 2}` → `{"click_element_by_index": {"index": 2}}`

**Zod 验证管道** (`validateAction()`):
- 格式修复后，校验工具名是否存在（找不到则抛出 `INVALID_TOOL_ARGS` 错误，列出可用工具名）
- 对单字段工具的原始值自动包装为 `{field: value}` 格式
- 用 Zod schema 严格验证参数类型和范围
- 无有效 action 时降级为 `{ wait: { seconds: 1 } }`

## 执行循环详解

每一步的完整流程 (`PageAgentCore.ts:233-349`):

```
Step N:
  ① Observing (L241)
     pageController.getBrowserState()
     → 获取 URL, title, simplifiedHTML
     → 检测 URL 变化（导航检测）
     → 检查剩余步骤数（预警）

  ② Thinking (L257)
     组装 system prompt + user prompt
     调用 LLM.invoke()
       → OpenAIClient 转换工具为 OpenAI 格式
       → 发送请求到 LLM API
       → normalizeResponse() 修复格式
       → Zod schema 验证参数
       → 自动重试（最多 2 次）
     LLM 返回 { evaluation, memory, goal, action }

  ③ Executing (L408)
     从 action 中提取工具名和参数
     tools.get(name).execute(params)
       → PageController 执行 DOM 操作
       → 模拟 W3C 标准事件序列
     记录执行结果和耗时

  ④ History (L282)
     存入 history 供下一步 LLM 参考
     检查是否 done → 退出循环
     step++ → 继续下一轮
```

**步间延迟**: `stepDelay`（默认 0.4s）在每步之间插入等待，避免过快操作导致页面来不及响应。

**累积等待追踪**: 内部状态 `totalWaitTime` 跟踪所有 `wait` 工具调用时长，累积 ≥ 3 秒时通过 Observation 机制向 LLM 发出警告。

**生命周期钩子** (`AgentConfig`):

| 钩子 | 触发时机 |
|------|---------|
| `onBeforeStep(agent, stepCount)` | 每步执行前 |
| `onAfterStep(agent, history)` | 每步执行后 |
| `onBeforeTask(agent)` | 任务开始前 |
| `onAfterTask(agent, result)` | 任务结束后（成功/失败） |
| `onDispose(agent, reason?)` |  agent 销毁时 |

**事件系统** (`PageAgentCore` 继承 `EventTarget`):

| 事件 | 类型 | 用途 |
|------|------|------|
| `statuschange` | Event | Agent 状态变化：`idle → running → completed/error` |
| `historychange` | Event | 历史数组更新（持久化，纳入 LLM 上下文） |
| `activity` | CustomEvent | 瞬时 UI 反馈：`thinking`、`executing`、`executed`、`retrying`、`error` |
| `dispose` | Event |  agent 清理触发 |

History Events（持久化）和 Activity Events（瞬时 UI 反馈，不纳入 LLM 上下文）是两个独立的信息流。

## DOM 操作实现

### 点击 (`actions.ts:64-126`)

完整的 W3C 指针事件序列：
```
scrollIntoView → pointerover → mouseover → pointerdown → mousedown
→ focus → pointerup → mouseup → click
```

包含 hit-test 机制：先移动指针到元素中心，检测该坐标处的最深层元素，确保点击到正确目标。

### 文本输入 (`actions.ts:131-234`)

严格类型检查 → 三种策略：
1. **input/textarea**: 直接设置 value + 触发 input/change 事件
2. **contenteditable (React)**: 合成 beforeinput + input 事件
3. **降级**: execCommand (兼容旧框架)

**React 受控组件绕过** (`utils/index.ts`): `getNativeValueSetter()` 获取原型链上原生的 `value` setter，绕过 React 对 value 的合成事件拦截，确保值正确写入。

### 悬停 (`hoverElement`)

```
scrollIntoView → pointerover/pointerenter → mouseover/mouseenter
→ 等待 100ms → pointerout/pointerleave → mouseout/mouseleave
```

### 按键 (`pressKey`)

```
focus({ preventScroll: true }) → keydown → keypress → keyup
```

### 滚动容器自动检测 (`actions.ts`)

双模式滚动机制：
- **指定 index**: 从元素向上遍历祖先链（最多 10 层），查找 `overflow-y/x: auto/scroll/overlay` 且有实际滚动空间的容器
- **未指定 index**: 页面级滚动，降级时从 `document.activeElement` → 全局搜索 fallback → `scrollingElement`

LLM 应通过浏览器状态中的 `data-scrollable` 属性指定目标容器。

### 元素索引查找 (`PageController.ts:23-42`)

```typescript
const element = selectorMap.get(index)     // 索引 → DOM 元素映射
if (!element.ref) throw Error(...)         // 确保有真实 DOM 引用
if (!isHTMLElement(element.ref)) throw ...  // 确保 HTMLElement
```

### XPath 查询 (`queryByXpath`)

```typescript
document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null)
```

用于测试 DSL 中的确定性元素定位，作为 AI 定位的 fallback。

## 关键设计决策

| 决策 | 原因 |
|------|------|
| MacroTool 合并而非多工具 | 减少模型选错工具的概率，强制结构化输出 |
| Zod schema 验证 | 编译时类型安全 + 运行时验证，拒绝非法参数 |
| 反思字段（evaluation/memory/goal）| 让 LLM 感知失败并调整策略，而非盲目重试 |
| AutoFixer 兼容层 | 不同 LLM 厂商 tool_call 格式差异大，需统一修复 |
| DOM 简化 + 索引 | LLM 无法操作原始 HTML，需要精简且有明确引用机制 |
| 步数限制 + 预警 | 防止无限循环，提前通知 LLM 收尾 |
| 观察（Observation）机制 | 检测导航变化等系统事件，注入到 LLM 上下文 |

## 核心文件索引

| 文件 | 职责 |
|------|------|
| `core/src/PageAgentCore.ts` | 主循环、MacroTool、prompt 组装 |
| `core/src/tools/index.ts` | 工具定义（click/input/scroll/done...） |
| `core/src/prompts/system_prompt.md` | LLM 系统提示词 |
| `core/src/utils/autoFixer.ts` | LLM 响应格式修复 |
| `llms/src/index.ts` | LLM 封装（重试、事件） |
| `llms/src/OpenAIClient.ts` | OpenAI 协议客户端 |
| `llms/src/types.ts` | MacroToolInput、Tool、Message 类型定义 |
| `page-controller/src/PageController.ts` | 页面控制器，协调 DOM 操作 |
| `page-controller/src/actions.ts` | 底层 DOM 操作（点击、输入、滚动） |
| `page-controller/src/dom/dom_tree/index.js` | DOM 树提取与索引分配 |
| `core/src/types.ts` | AgentConfig、AgentReflection、HistoricalEvent、生命周期钩子类型 |
| `llms/src/utils.ts` | modelPatch() 模型参数修补、zodToOpenAITool 工具格式转换 |
| `llms/src/errors.ts` | InvokeError 错误体系（可重试 vs 不可重试） |
| `page-controller/src/dom/index.ts` | getFlatTree、flatTreeToString、新增元素检测、可滚动数据 |
| `page-controller/src/dom/getPageInfo.ts` | 视口/页面尺寸计算，为滚动提示提供数据 |
| `page-controller/src/mask/SimulatorMask.ts` | 可视化遮罩层 + 动画 AI 光标 |
| `page-controller/src/utils/index.ts` | 类型守卫、iframe 辅助、React 原生 value setter 绕过 |
