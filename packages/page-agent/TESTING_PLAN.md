# UI 自动化测试实现计划

## Context

Page Agent 已具备自然语言控制浏览器的能力，但缺乏测试专用能力。本计划在现有架构上新增测试层，DSL 规范参考 Midscene.js，以 AI 驱动为主、确定性操作为辅。

**核心思路：**
- 所有 AI 操作用 `ai` 前缀关键字，自然语言描述意图
- 每个操作支持可选 `xpath` 参数作为定位提示（优先于 AI 定位）
- 断言和数据提取均由 AI 驱动
- 确定性操作作为补充（sleep, javascript）

用户旅程：**自然语言描述 → AI 生成 DSL → 用户审查/编辑 → 执行 → 测试报告**

---

## 用户故事

### 角色：测试编写者

### E1: 自然语言生成测试用例
- **US-1.1** 用自然语言描述测试场景，AI 自动生成可执行的测试 DSL
- **US-1.2** 查看 AI 生成的 DSL 内容
- **US-1.3** 编辑 AI 生成的 DSL（修改 prompt、调整步骤、增删操作）

### E2: 执行测试并获取报告
- **US-2.1** 一键运行测试，实时看到每个步骤的执行进度
- **US-2.2** 步骤失败时，看到失败原因和页面截图
- **US-2.3** 测试完成后看到汇总报告

### E3: 断言与数据提取
- **US-3.1** 用自然语言断言页面状态（AI 判断通过/失败）
- **US-3.2** 提取页面数据为结构化 JSON，供后续步骤使用
- **US-3.3** 在断言中指定自定义错误信息

### E4: 逻辑控制
- **US-4.1** 等待某个自然语言描述的条件满足（AI 判断）
- **US-4.2** 固定等待时间
- **US-4.3** 在测试过程中主动截图记录

### E5: 交互操作
- **US-5.1** 点击、输入、悬停、按键、滚动（AI 定位或 xpath 提示）
- **US-5.2** 执行复杂多步操作（ai: 通用指令）
- **US-5.3** 执行自定义 JavaScript

### E6: 测试管理
- **US-6.1** 保存测试用例，下次打开时可重新运行
- **US-6.2** 导出测试报告（JSON 格式）

### 入口设计
- Panel 模式切换按钮（自动化 / 测试）
- 测试模式下显示 TestPanel

---

## DSL 规范

参考 Midscene.js，以 AI 驱动为核心，确定性操作为补充。

### 结构

```yaml
web:
  url: https://www.bing.com

tasks:
  - name: 搜索天气
    flow:
      # AI 通用操作
      - ai: 搜索 "今日天气"

      # 即时操作（AI 定位 + 精确操作）
      - aiTap: 搜索按钮
      - aiInput: 搜索输入框
        value: "今日天气"
      - aiHover: 天气卡片
      - aiKeyboardPress: 搜索框
        keyName: Enter
      - aiScroll: 页面
        direction: down

      # 等待
      - sleep: 3000
      - aiWaitFor: 搜索结果加载完成
        timeout: 10000

      # 断言
      - aiAssert: 搜索结果中包含天气信息
        name: 天气结果验证

      # 数据提取
      - aiQuery: 提取第一条天气结果的温度，返回格式 { temperature: string }
        name: weatherTemp

      # 截图记录
      - recordToReport: 搜索结果页
        content: 验证天气搜索功能正常

      # JavaScript 执行
      - javascript: document.title
        name: pageTitle
```

### DSL 关键字

#### AI 通用操作

| 关键字 | 参数 | 说明 |
|--------|------|------|
| `ai:` | prompt, deepLocate? | AI 执行任意操作，可包含多步。`deepLocate` 开启深度元素定位 |

#### 即时操作（单步 AI 定位 + 精确执行）

| 关键字 | 参数 | 说明 |
|--------|------|------|
| `aiTap:` | prompt, xpath? | AI 定位元素并点击 |
| `aiHover:` | prompt, xpath? | AI 定位元素并悬停 |
| `aiInput:` | prompt, value, xpath? | AI 定位输入框并输入文本（`value` 为最终文本内容） |
| `aiKeyboardPress:` | prompt, keyName, xpath? | AI 定位元素并按下按键（Enter/Tab/Escape 等） |
| `aiScroll:` | prompt?, direction?, distance?, xpath? | AI 定位元素并滚动。direction: up/down/left/right |

#### 断言与数据提取

| 关键字 | 参数 | 说明 |
|--------|------|------|
| `aiAssert:` | prompt, name?, errorMessage? | AI 断言。`name` 用于报告标识，`errorMessage` 自定义失败信息 |
| `aiQuery:` | prompt, name | AI 提取数据为 JSON。`name` 为结果 key |
| `aiWaitFor:` | prompt, timeout? | AI 等待条件满足，默认超时 30000ms |

#### 工具操作

| 关键字 | 参数 | 说明 |
|--------|------|------|
| `sleep:` | ms | 固定等待（毫秒） |
| `recordToReport:` | title, content? | 截图并添加描述到报告 |
| `javascript:` | code, name? | 执行 JS 代码，`name` 为返回值 key |

#### xpath 参数（所有 AI 操作通用）

所有 AI 即时操作（aiTap/aiHover/aiInput/aiKeyboardPress/aiScroll）支持可选 `xpath` 参数：
- 若提供 xpath，优先使用 xpath 定位元素
- 未提供时，由 AI 根据页面状态定位

---

## 类型定义

**新建** `packages/core/src/testing/types.ts`

```typescript
interface TestSpec {
  web?: { url: string }
  tasks: TestTask[]
}

interface TestTask {
  name: string
  flow: FlowStep[]
}

type FlowStep =
  // AI 通用操作
  | { ai: string; deepLocate?: boolean }

  // 即时操作
  | { aiTap: string; xpath?: string }
  | { aiHover: string; xpath?: string }
  | { aiInput: string; value: string; xpath?: string }
  | { aiKeyboardPress: string; keyName: string; xpath?: string }
  | { aiScroll: string; direction?: 'up' | 'down' | 'left' | 'right'; distance?: number; xpath?: string }

  // 断言与提取
  | { aiAssert: string; name?: string; errorMessage?: string }
  | { aiQuery: string; name: string }
  | { aiWaitFor: string; timeout?: number }

  // 工具
  | { sleep: number }
  | { recordToReport: string; content?: string }
  | { javascript: string; name?: string }

// 执行上下文（存储 aiQuery/javascript 的命名结果）
interface RunContext {
  variables: Record<string, unknown>
  pageController: PageController
}

// 报告类型
interface TestReport {
  specName: string
  startedAt: string
  completedAt: string
  totalDuration: number
  summary: { total: number; passed: number; failed: number; skipped: number }
  tasks: TaskReport[]
  environment: { url: string; viewport: { width: number; height: number } }
  // aiQuery/javascript 的命名结果
  data: Record<string, unknown>
}

interface TaskReport {
  name: string
  status: 'passed' | 'failed' | 'error'
  duration: number
  steps: StepReport[]
}

interface StepReport {
  instruction: string          // 原始 DSL 指令文本
  type: FlowStep['type']       // 步骤类型
  status: 'passed' | 'failed' | 'skipped' | 'error'
  duration: number
  result?: string              // 执行结果描述
  actual?: unknown             // 实际值
  expected?: string            // 预期描述
  screenshot?: string          // base64
  error?: string
  name?: string                // 命名步骤（aiQuery/aiAssert 的 name）
}
```

---

## 实现计划

### Phase 1: 基础能力

**新建** `packages/core/src/testing/types.ts` — 上述类型定义

**修改** `packages/page-controller/src/PageController.ts`
- `queryByXpath(xpath: string): Promise<HTMLElement | null>` — xpath 查询元素
- `getElementDetails(index: number): Promise<ElementDetails>` — 元素详情（文本、属性、可见性、位置）
- `captureScreenshot(): Promise<string>` — 截图 base64
- `simulateHover(element: HTMLElement): Promise<void>` — 模拟悬停
- `simulateKeyPress(element: HTMLElement, key: string): Promise<void>` — 模拟按键

### Phase 2: DSL 解析器

**新建** `packages/core/src/testing/parser.ts`
- js-yaml 解析 YAML
- zod runtime 校验
- 返回类型化的 `TestSpec`

**新建** `packages/core/src/testing/index.ts` — 统一导出

依赖：`js-yaml` 添加到 `packages/core/package.json`

### Phase 3: Test Runner（核心）

**新建** `packages/core/src/testing/runner.ts`

```typescript
export class TestRunner {
  constructor(
    private pageController: PageController,
    private executeAiAction: (prompt: string) => Promise<string>,  // 复用 agent 执行 ai: 步骤
    private executeAiLocate: (prompt: string, xpath?: string) => Promise<HTMLElement>,  // AI 定位元素
    private executeAiAssert: (prompt: string) => Promise<{ passed: boolean; reason: string }>,  // AI 断言
    private executeAiQuery: (prompt: string) => Promise<Record<string, unknown>>,  // AI 提取数据
  ) {}

  async run(spec: TestSpec): Promise<TestReport>
}
```

**执行逻辑：**

| 步骤类型 | 执行方式 |
|----------|----------|
| `ai:` | 调用 `executeAiAction(prompt)` — 复用现有 PageAgentCore 的单步执行能力 |
| `aiTap:` | `executeAiLocate()` 定位 → `pageController.clickElement()` |
| `aiHover:` | `executeAiLocate()` 定位 → `pageController.simulateHover()` |
| `aiInput:` | `executeAiLocate()` 定位 → `pageController.inputText()` |
| `aiKeyboardPress:` | `executeAiLocate()` 定位 → `pageController.simulateKeyPress()` |
| `aiScroll:` | `executeAiLocate()` 定位 → `pageController.scroll()` |
| `aiAssert:` | `executeAiAssert()` — AI 获取页面状态并判断 |
| `aiQuery:` | `executeAiQuery()` — AI 提取结构化数据 |
| `aiWaitFor:` | 轮询 `executeAiAssert()` 直到通过或超时 |
| `sleep:` | `waitFor(ms / 1000)` |
| `recordToReport:` | `pageController.captureScreenshot()` |
| `javascript:` | `pageController.executeJavascript()` |

**关键设计：**
- TestRunner 本身不含 LLM 逻辑，通过注入的回调函数执行 AI 操作
- 回调函数在 PageAgent 层实现，复用现有 LLM + Tool 体系
- `xpath` 优先：若提供 xpath，先用 xpath 定位，失败才 fallback 到 AI
- 失败步骤自动截图

### Phase 4: AI 操作实现

**修改** `packages/core/src/PageAgentCore.ts` 或 **新建** `packages/core/src/testing/ai-executor.ts`

为 TestRunner 提供 AI 回调实现：

- `executeAiAction(prompt)` — 构造 LLM 请求，复用现有 tool 执行 loop（单步）
- `executeAiLocate(prompt, xpath?)` — 调用 LLM 定位元素，返回 HTMLElement
- `executeAiAssert(prompt)` — 获取页面快照 + LLM 判断断言
- `executeAiQuery(prompt)` — 获取页面快照 + LLM 提取结构化数据

**新建** `packages/core/src/prompts/test_generation_prompt.md`
- DSL 生成专用 prompt，指示 LLM 输出规范格式的 YAML

**新建** `packages/core/src/prompts/test_locate_prompt.md`
- 元素定位 prompt，让 LLM 从页面状态中找到目标元素

**新建** `packages/core/src/prompts/test_assert_prompt.md`
- 断言判断 prompt，让 LLM 基于页面快照判断断言是否通过

**新建** `packages/core/src/prompts/test_query_prompt.md`
- 数据提取 prompt，让 LLM 基于页面快照提取结构化数据

### Phase 5: UI 集成

**新建** `packages/page-agent/src/TestPanel.ts`
- DSL 编辑区（textarea）
- "生成测试" 按钮
- "运行测试" 按钮（实时进度）
- "保存用例" 按钮（localStorage）
- "导出报告" 按钮（JSON 下载）

**新建** `packages/page-agent/src/TestReportPanel.ts`
- 汇总统计
- 步骤列表（按 task 分组，可展开）
- 失败步骤截图
- 命名数据展示（aiQuery/javascript 的 name 结果）

**修改** `packages/page-agent/src/RecordingPanel.ts`
- 添加模式切换按钮（自动化 / 测试）

**修改** `packages/page-agent/src/PageAgent.ts`
- `generateTestDSL(description: string): Promise<string>`
- `runTest(dsl: string): Promise<TestReport>`
- `saveTestSpec(name: string, dsl: string): void`
- `loadTestSpecs(): Array<{ name: string; dsl: string }>`

---

## 文件清单

### 新建文件
| 文件 | 说明 |
|------|------|
| `packages/core/src/testing/types.ts` | DSL 和报告类型 |
| `packages/core/src/testing/parser.ts` | YAML DSL 解析器 |
| `packages/core/src/testing/runner.ts` | 测试运行器 |
| `packages/core/src/testing/ai-executor.ts` | AI 回调实现（定位/断言/提取） |
| `packages/core/src/testing/index.ts` | 统一导出 |
| `packages/core/src/prompts/test_generation_prompt.md` | DSL 生成 prompt |
| `packages/core/src/prompts/test_locate_prompt.md` | 元素定位 prompt |
| `packages/core/src/prompts/test_assert_prompt.md` | 断言判断 prompt |
| `packages/core/src/prompts/test_query_prompt.md` | 数据提取 prompt |
| `packages/page-agent/src/TestPanel.ts` | 测试模式 UI |
| `packages/page-agent/src/TestReportPanel.ts` | 测试报告 UI |

### 修改文件
| 文件 | 修改内容 |
|------|----------|
| `packages/page-controller/src/PageController.ts` | 新增 queryByXpath/getElementDetails/captureScreenshot/simulateHover/simulateKeyPress |
| `packages/page-agent/src/PageAgent.ts` | 新增测试 API + AI 回调绑定 |
| `packages/page-agent/src/RecordingPanel.ts` | 添加模式切换 |
| `packages/core/package.json` | 添加 js-yaml 依赖 |

---

## 实现顺序

```
Phase 1 (基础能力) → Phase 2 (DSL 解析) → Phase 3 (Runner) → Phase 4 (AI 实现) → Phase 5 (UI)
```

Phase 1-3 串行，Phase 4 依赖 Phase 3 的回调接口定义，Phase 5 依赖全部。

---

## 验证方式

1. **Phase 1**：控制台调用 `pageController.queryByXpath('//button')` 等新方法
2. **Phase 2**：解析示例 YAML，校验输出 `TestSpec` 结构正确
3. **Phase 3**：注入 mock 回调，手写 YAML 用例，`new TestRunner(...).run(spec)` 执行，检查报告
4. **Phase 4**：注入真实 AI 回调，运行包含 aiTap/aiAssert/aiQuery 的用例
5. **端到端**：Panel 切换测试模式 → 输入"验证 Bing 搜索功能" → 生成 DSL → 编辑 → 运行 → 查看报告 → 导出 → 保存
