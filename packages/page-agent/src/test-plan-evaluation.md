# 计划评估：基于核心技术方案的重新审视

## 当前实现状态

计划中的 **Phase 1-3 和 Phase 5 已基本实现**：

| Phase | 状态 | 已实现文件 |
|-------|------|-----------|
| Phase 1: 基础能力 | ✅ 已实现 | `PageController.ts` 新增 5 个方法 |
| Phase 2: DSL 解析器 | ✅ 已实现 | `core/src/testing/parser.ts`, `types.ts` |
| Phase 3: Test Runner | ✅ 已实现 | `core/src/testing/runner.ts` |
| Phase 4: AI 操作实现 | ⚠️ 有严重问题 | `core/src/testing/ai-executor.ts` |
| Phase 5: UI 集成 | ✅ 已实现 | `page-agent/src/TestPanel.ts` |

## 基于核心技术方案的评估

### 问题 1: AiExecutor 绕过了 MacroTool 协议（严重）

**现状**: `ai-executor.ts` 直接调用 `this.llm.invoke(messages, undefined as any, ...)` 传入 `undefined` 作为 tools 参数。

**与核心架构的冲突**:

核心架构中，LLM 的输出是通过 **MacroTool → tool_calls → Zod 验证 → 执行** 的路径（`PageAgentCore.ts:260-263, 416`）。但 `AiExecutor` 把 tools 传 `undefined`，这意味着：
- LLM 以纯文本形式返回结果（不是 tool_calls）
- 无 Zod schema 约束输出格式
- 依赖正则表达式 `/\{[\s\S]*\}/` 解析 JSON（`ai-executor.ts:149`, `183`）
- 丧失了 autoFixer 的格式修复能力

**后果**: `executeAiLocate` 用正则提取 index（`/\d+/.exec(text)`），`executeAiAssert` 和 `executeAiQuery` 用正则提取 JSON——这些都很脆弱，不同模型的输出格式差异会导致频繁解析失败。

**建议修复**: 为每个 AI 操作定义专用的 MacroTool（如 `LocateOutput`, `AssertOutput`, `QueryOutput`），复用现有的 MacroTool + Zod 验证 + autoFixer 体系。

### 问题 2: `executeAiLocate` 实现有多处 Bug（严重）

**Bug 2a**: LLM 返回 index 后，代码尝试用 `executeJavascript` 获取元素，然后又用 `document.querySelector` 在 **主线程** 获取——但 `executeJavascript` 执行在 PageController 的上下文中，`document.querySelector('[data-test-target]')` 在 `ai-executor.ts:117` 执行在 PageAgent 的上下文中，两者可能是不同的 document（iframe 场景）。

**Bug 2b**: `clickElement(index)` 作为获取元素引用的副作用被调用（`ai-executor.ts:91`），会触发真实的点击事件，可能改变页面状态。

**Bug 2c**: `data-index` 属性不存在于 DOM 中。DOM 提取引擎（`dom_tree/index.js`）的 `highlightIndex` 是存在 JS 对象中的，不会写到 DOM 的 `data-index` 属性上。`document.querySelector('[data-index="${index}"]')` 永远返回 null。

**根本原因**: `executeAiLocate` 试图返回 `HTMLElement`，但现有架构中 `PageController` 的 `selectorMap` 是 private 的，且不在 DOM 属性上暴露索引。

**建议修复**:
- 方案 A: `executeAiLocate` 只返回 index（number），不返回 HTMLElement。Runner 直接用 `pageController.clickElement(index)` 等方法。
- 方案 B: 在 PageController 上暴露 `getElementByIndex(index): HTMLElement` 公开方法。

### 问题 3: `elementToIndex` 在 Runner 中也有同样的 DOM 查询问题（严重）

`runner.ts:344-354` 用 `document.querySelectorAll('[data-index]')` 查找元素索引——同样，DOM 中不存在 `data-index` 属性，这个方法永远返回 -1。

这意味着 `aiTap`、`aiInput` 等操作走 `executeAiLocate` → `elementToIndex` 路径时全部会失败。

### 问题 4: Phase 4 的 prompt 设计过于简陋（中等）

**现状**: AI 操作的 system prompt 都是内联字符串（`ai-executor.ts:37-39`, `65-71`），缺少：
- 现有的 SYSTEM_PROMPT 中的页面交互规则（索引引用、不重复失败操作）
- 对 `<browser_state>` 格式的说明（`[index]<tag>text</>`）
- 历史上下文

计划中提到的 4 个专用 prompt 文件（`test_locate_prompt.md`, `test_assert_prompt.md`, `test_query_prompt.md`, `test_generation_prompt.md`）均未创建。

### 问题 5: 架构层次跨越（设计）

`TestRunner` 直接依赖 `PageController`（`runner.ts:29`），而 `AiCallbacks` 接口返回 `HTMLElement`（`types.ts:206`），迫使 TestRunner 在 runner 层处理 DOM 元素到索引的转换（`elementToIndex` 方法）。

按照现有架构的 **Module Boundaries**（AGENTS.md）：
- Core 导入 PageController，通过 index 调用操作
- 工具通过 `this.pageController.methodName()` 交互
- 不应跨层操作 DOM 元素

**建议**: `AiCallbacks.executeAiLocate` 应返回 `number`（索引），而非 `HTMLElement`。所有 DOM 操作保持在 PageController 层内。

## 总结：需要修复的关键问题

| # | 问题 | 严重度 | 建议修复 |
|---|------|--------|---------|
| 1 | AiExecutor 绕过 MacroTool 协议 | 严重 | 为 locate/assert/query 定义专用 MacroTool |
| 2 | executeAiLocate 返回 HTMLElement 不可行 | 严重 | 改为返回 index (number) |
| 3 | elementToIndex 的 data-index DOM 查询不存在 | 严重 | 消除此方法，locate 直接返回 index |
| 4 | AI prompt 缺失且过于简陋 | 中等 | 创建专用 prompt，复用现有 prompt 模式 |
| 5 | 架构层次跨越 | 中等 | AiCallbacks 返回 index 而非 HTMLElement |

## Phase 4 修正方案

核心思路：**复用现有 MacroTool 体系**，而非另起炉灶。

### 修正 1: AiCallbacks 接口改为返回 index

```typescript
// types.ts
export interface AiCallbacks {
  executeAiAction: (prompt: string) => Promise<string>
  executeAiLocate: (prompt: string, xpath?: string) => Promise<number>  // 返回 index
  executeAiAssert: (prompt: string) => Promise<{ passed: boolean; reason: string }>
  executeAiQuery: (prompt: string) => Promise<Record<string, unknown>>
}
```

### 修正 2: AiExecutor 使用 MacroTool 模式

为 locate/assert/query 各定义一个 Tool + Zod schema，通过 MacroTool 协议约束 LLM 输出：

- `LocateOutput`: `{ index: number }` — LLM 返回匹配元素的索引
- `AssertOutput`: `{ passed: boolean, reason: string }` — LLM 返回判断结果
- `QueryOutput`: `{ data: Record<string, unknown> }` — LLM 返回提取的数据

复用 `#llm.invoke()` + `normalizeResponse` 体系，享受 autoFixer + Zod 验证 + 重试的好处。

### 修正 3: Runner 直接用 index 调用 PageController

```typescript
// runner.ts - aiTap 简化
case 'aiTap': {
  const index = await this.callbacks.executeAiLocate(step.aiTap, step.xpath)
  const result = await this.pageController.clickElement(index)
  // 不再需要 elementToIndex 转换
}
```

### 修正 4: xpath 定位也需要 index

```typescript
// ai-executor.ts
async executeAiLocate(prompt: string, xpath?: string): Promise<number> {
  if (xpath) {
    const el = await this.pageController.queryByXpath(xpath)
    if (el) return this.pageController.findElementIndex(el)  // 新增方法
  }
  // AI locate via MacroTool
  ...
}
```

需在 PageController 新增 `findElementIndex(element: HTMLElement): number` 方法，利用内部 selectorMap 反查索引。

### 修正 5: 创建专用 prompt 文件

按原计划创建 4 个 prompt 文件，但要融入现有 prompt 模式：
- 使用 `<browser_state>` 标签包裹页面状态
- 说明 `[index]<tag>text</>` 格式
- 约束 LLM 只返回 tool_calls 格式

## 修正后需改动的文件清单

| 文件 | 改动 |
|------|------|
| `core/src/testing/types.ts` | `AiCallbacks.executeAiLocate` 返回 `number` |
| `core/src/testing/ai-executor.ts` | 重写，使用 MacroTool 模式 |
| `core/src/testing/runner.ts` | 移除 `elementToIndex`，简化 ai* 步骤执行 |
| `page-controller/src/PageController.ts` | 新增 `findElementIndex(el): number` |
| `core/src/prompts/test_locate_prompt.md` | 新建：元素定位 prompt |
| `core/src/prompts/test_assert_prompt.md` | 新建：断言判断 prompt |
| `core/src/prompts/test_query_prompt.md` | 新建：数据提取 prompt |
| `core/src/prompts/test_generation_prompt.md` | 新建：DSL 生成 prompt |
