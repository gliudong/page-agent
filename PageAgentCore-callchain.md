# PageAgentCore 执行循环调用链分析

## Context

基于 PageAgentCore.ts 的运行日志，梳理出完整的调用链和实现逻辑。日志展示了一个搜索策略 ID 的任务，经历了 10 个 step，包含工具调用成功/失败/重试的过程。

## 整体架构

```
PageAgentCore.execute()          # 主循环 (L197-350)
  ├── PageController.showMask()  # 显示遮罩
  └── while(true) 循环
        ├── 1. Observing        → PageController.getBrowserState()
        ├── 2. Thinking         → LLM.invoke() → MacroTool
        ├── 3. Tool Execution   → tools.get(name).execute()
        │     └── PageController.clickElement / inputText / ...
        └── 4. History & Done   → #onDone() / return
```

## 逐步调用链（对应日志）

### Step 入口: `execute(task)` (L197)

```
execute("搜索策略 ss-policy-vdlq9ans7r")
  → 初始化 history, states, abortController
  → pageController.showMask()
  → while(true) { ... }
```

### Phase 1: Observing (L241-244)

**日志**: `step: 1` → `👀 Observing...`

**代码路径**:
```
console.group(`step: ${step}`)          // L235
console.log('👀 Observing...')           // L241
this.pageController.getBrowserState()   // L243  → 获取当前页面状态 (URL, title, simplifiedHTML)
this.#handleObservations(step)           // L244  → 检测导航变化、步骤警告等
```

**`#handleObservations()`** (L512-551):
- 检测 URL 变化 → 推入 observations
- 检测步骤数超过阈值 → 警告
- 将 observations 推入 history

### Phase 2: Thinking (L257-263)

**日志**: `🧠 Thinking...`

**代码路径**:
```
const messages = [
  { role: 'system', content: #getSystemPrompt() },      // L248-249
  { role: 'user', content: await #assembleUserPrompt() } // L250
]
const macroTool = { AgentOutput: #packMacroTool() }      // L253
this.#llm.invoke(messages, macroTool, signal, options)   // L260-263
```

**`#assembleUserPrompt()`** (L553-621) 构建:
- 用户任务指令
- 历史步骤摘要
- 当前浏览器状态 (simplifiedHTML)
- 系统观察

**`#packMacroTool()`** (L361-444) 构建 MacroTool:
- 将所有工具 (click, input, scroll, done...) 合并为一个 `AgentOutput` 工具
- Schema: `{ evaluation_previous_goal, memory, next_goal, action: { toolName: params } }`
- LLM 必须每步调用此工具

### Phase 3: MacroTool 执行 (L381-441)

**日志**: `MacroTool input {evaluation_previous_goal: '...', memory: '...', next_goal: '...', action: {...}}`

**代码路径**:
```
input = macroResult.input        // L268
output = macroResult.output      // L269
// 提取反思字段
reflection = { evaluation_previous_goal, memory, next_goal }  // L270-274
// 提取动作
actionName = Object.keys(input.action)[0]                     // L275
```

**格式化输出** (L392-402):
```
✅: evaluation_previous_goal    // L394
💾: memory                      // L395
🎯: next_goal                   // L396
```

### Phase 4: Tool 执行 (L408-419)

**日志**: `Executing tool: click_element_by_index {index: 0}` → `Tool (click_element_by_index) executed for 609ms ✅`

**代码路径**:
```
const tool = tools.get(toolName)              // L405
const result = await tool.execute.bind(this)() // L416
const duration = Date.now() - startTime       // L418
```

**工具到 PageController 的映射** (`core/src/tools/index.ts`):

| 工具名 | Tool.execute() | PageController 方法 |
|--------|---------------|-------------------|
| `click_element_by_index` | L90 | `pageController.clickElement(index)` |
| `input_text` | L106 | `pageController.inputText(index, text)` |
| `done` | L39 | 直接返回 (主循环处理) |
| `scroll` | L143 | `pageController.scroll(options)` |

### Phase 5: 历史记录 & 循环控制 (L282-349)

```
history.push({ type: 'step', stepIndex, reflection, action, usage })  // L282-290
#emitHistoryChange()                                                    // L291

if (actionName === 'done') { ... return }  // L301-313 退出循环
step++                                      // L333
if (step > maxSteps) { ... return }         // L334-346 超限退出
await waitFor(stepDelay)                    // L348 步间延迟
```

## 日志中的关键场景分析

### 工具调用失败 (step 2-7)

```
Tool (input_text) executed for 1ms ❌ Failed to input text: Error: Element is not an input, textarea, or contenteditable
```

**调用链**:
```
PageAgentCore.execute() → #packMacroTool.execute()
  → tools.get('input_text').execute()           // tools/index.ts:106
    → pageController.inputText(2, 'ss-policy-...')  // PageController.ts:284
      → getElementByIndex(2)                    // 获取 DOM 元素
      → inputTextElement(element, text)         // actions.ts:131
        → isInputElement(element) 检查失败       // actions.ts:134
        → throw Error('Element is not an input, textarea, or contenteditable')
```

LLM 在后续 step 中通过 `evaluation_previous_goal` 感知失败，调整策略（点击按钮展开搜索区域），最终在 step 8 找到正确的 input 元素。

### 任务完成 (step 10)

```
Tool (done) executed for 0ms
Task completed true 已成功查询策略 ID 'ss-policy-vdlq9ans7r'...
```

**调用链**:
```
actionName === 'done'                          // L301
  → this.#onDone(success)                     // L305 → 隐藏 mask, 设置 status='done'
  → return { success, data: text, history }   // L306-312
```

## 核心文件与关键行号

| 文件 | 关键行号 | 说明 |
|------|---------|------|
| `core/src/PageAgentCore.ts` | L197-350 | 主循环 execute() |
| `core/src/PageAgentCore.ts` | L361-444 | MacroTool 打包与执行 |
| `core/src/PageAgentCore.ts` | L512-551 | 观察处理 |
| `core/src/tools/index.ts` | L28-185 | 工具定义 |
| `page-controller/src/actions.ts` | L64-126 | click 实现 |
| `page-controller/src/actions.ts` | L131-234 | input 实现 (含 element 类型检查) |
| `page-controller/src/PageController.ts` | L139-175 | getBrowserState() |
| `page-controller/src/PageController.ts` | L254-279 | clickElement() |
| `page-controller/src/PageController.ts` | L284-301 | inputText() |
