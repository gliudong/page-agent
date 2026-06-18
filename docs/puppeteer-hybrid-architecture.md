# Page-Agent Puppeteer 混合架构实现计划

## Context

page-agent 当前是一个纯前端的浏览器自动化框架，通过直接在浏览器中运行来控制页面。用户希望在 Node.js 环境中运行 page-agent，以支持服务端自动化任务和 CI/CD 集成。

本计划通过引入接口抽象，实现混合架构：既保持现有浏览器模式，又支持基于 puppeteer 的 Node.js 模式。

## 推荐方案

### 核心设计：接口抽象 + 双实现

1. **定义统一接口** `IPageController`
2. **现有实现适配** `PageController implements IPageController`
3. **新增 Puppeteer 实现** `PuppeteerController implements IPageController`
4. **PageAgentCore 改用接口类型**，透明支持两种模式

## 实现步骤

### Step 1: 定义 IPageController 接口

> **审查修订说明**：
> - **类型来源**：`BrowserState`、`ElementDetails` 已在 `PageController.ts:35-58` 导出，**不要重复定义**。`ActionResult` 当前在 `PageController.ts:46-49` 未导出，需补 `export`。`ScrollOptions`/`ScrollHorizontallyOptions` 尚不存在，需新建并回填到 `PageController.scroll`/`scrollHorizontally` 签名。
> - **去掉 `extends EventTarget`**：`PageAgentCore` 全代码库从不调用 `addEventListener`，事件只被浏览器侧的 `patches/antd.ts` 消费。Node 模式无 UI，不需要事件。接口不应强制要求 `EventTarget`，否则 `PuppeteerController` 会被迫写空实现的 `addEventListener`/`removeEventListener`（会破坏父类行为）。
> - **文件路径**：`packages/page-controller/src/index.ts` **不存在**，包入口直接是 `PageController.ts`（见 `package.json` 的 `main`/`exports` 与 `vite.config.js:31`）。

**Step 1a: 在 `PageController.ts` 中补齐类型导出与新建 Scroll 类型**

```typescript
// PageController.ts:46-49  —— 给 ActionResult 补 export
export interface ActionResult {
  success: boolean
  message: string
}

// PageController.ts 新增（建议放在 ElementDetails 之后）
export interface ScrollOptions {
  down: boolean
  numPages: number
  pixels?: number
  index?: number
}

export interface ScrollHorizontallyOptions {
  right: boolean
  pixels: number
  index?: number
}

// PageController.ts:328 —— 回填 scroll 签名
async scroll(options: ScrollOptions): Promise<ActionResult> { ... }

// PageController.ts:360 —— 回填 scrollHorizontally 签名
async scrollHorizontally(options: ScrollHorizontallyOptions): Promise<ActionResult> { ... }
```

**Step 1b: 新建文件 `packages/page-controller/src/IPageController.ts`**

```typescript
import type {
  ActionResult,
  BrowserState,
  ElementDetails,
  ScrollHorizontallyOptions,
  ScrollOptions,
} from './PageController'

/**
 * PageController 的抽象接口。
 *
 * 设计原则：
 * - 不继承 EventTarget（Node 模式无 UI，不需要事件；
 *   浏览器侧的 PageController 仍保留 extends EventTarget，但不作为接口契约）
 * - 仅声明 PageAgentCore 实际依赖的方法（见审查文档"core 依赖的 14 个方法清单"）
 * - 其余方法（queryByXpath/getElementDetails/captureScreenshot/findElementIndex/updateTree）
 *   不在 core 调用路径上，标为可选
 */
export interface IPageController {
  // ===== 必需方法（PageAgentCore + tools 实际调用）=====

  // 状态查询
  getLastUpdateTime(): Promise<number>
  getBrowserState(): Promise<BrowserState>

  // 元素操作（对应 core/src/tools/index.ts 的各工具）
  clickElement(index: number): Promise<ActionResult>
  inputText(index: number, text: string): Promise<ActionResult>
  selectOption(index: number, optionText: string): Promise<ActionResult>
  scroll(options: ScrollOptions): Promise<ActionResult>
  scrollHorizontally(options: ScrollHorizontallyOptions): Promise<ActionResult>
  executeJavascript(script: string): Promise<ActionResult>
  hoverElement(index: number): Promise<ActionResult>
  pressKey(index: number, key: string): Promise<ActionResult>

  // Mask / 清理 / 生命周期
  showMask(): Promise<void>
  hideMask(): Promise<void>
  cleanUpHighlights(): Promise<void>
  dispose(): void

  // ===== 可选方法（浏览器侧需要，Node 侧可空实现）=====

  // DOM 树更新：浏览器侧由 PageController 内部调用，
  // Puppeteer 侧通过 page.evaluate 走另一条路，故接口标可选
  updateTree?(): Promise<string>

  // 测试支持：Node 侧无 HTMLElement 引用可返回，故返回 null（见 Step 3 queryByXpath）
  queryByXpath?(xpath: string): Promise<HTMLElement | null>
  getElementDetails?(index: number): Promise<ElementDetails>
  captureScreenshot?(): Promise<string>
}

// 从 PageController.ts re-export 共享类型，供外部消费者统一从本包导入
export type {
  ActionResult,
  BrowserState,
  ElementDetails,
  ScrollHorizontallyOptions,
  ScrollOptions,
}
```

**Step 1c: 暴露导出（两条路径任选其一）**

由于 `src/index.ts` 不存在，推荐**最小改动方案**：直接在 `PageController.ts` 顶部追加一行。

```typescript
// PageController.ts 文件顶部新增
export * from './IPageController'
```

> 替代方案：若希望保持入口整洁，可新建真正的 barrel `src/index.ts` 并把 `package.json` 的 `main`/`types`/`exports["."]` 指过去，但这会动到构建配置（`vite.config.js:31`），改动面更大，不推荐在本次一起做。

**Step 1d: 让 `PageController` 实现接口**

```typescript
// PageController.ts:68 —— 加 implements（ extends EventTarget 保持不变）
export class PageController extends EventTarget implements IPageController {
  // 现有实现保持不变
}
```

### Step 2: 修改 PageAgentCore 使用接口

**修改文件**: `packages/core/src/PageAgentCore.ts`

```typescript
// 第7行，修改导入
import type { BrowserState, IPageController } from '@page-agent/page-controller'

// 第30行，修改类型定义
export type PageAgentCoreConfig = AgentConfig & { pageController: IPageController }

// 第67行，修改成员类型
readonly pageController: IPageController
```

### Step 3: 创建 PuppeteerController

**新建包**: `packages/puppeteer-controller/`

**package.json**:
```json
{
  "name": "@page-agent/puppeteer-controller",
  "version": "0.0.1",
  "type": "module",
  "main": "src/index.ts",
  "dependencies": {
    "@page-agent/page-controller": "workspace:*",
    "puppeteer": "^22.0.0"
  },
  "devDependencies": {
    "typescript": "^5.7.2"
  }
}
```

**src/PuppeteerController.ts**:

> **审查修订说明**：
> 1. **不继承 `EventTarget`**：接口已去掉 `extends EventTarget`，故此处无需 `extends EventTarget`，也**删除原计划 434-436 行的空实现 `addEventListener`/`removeEventListener`**（它们会破坏父类行为，且 core 从不调用）。
> 2. **`hoverElement`/`pressKey` 是必需方法**，不可省略——扩展包的 `RemotePageController` 正是漏了这两个（靠 `as any` 蒙混），导致对应工具 `hover_element_by_index`/`press_key` 运行时报错。本类的实现已在下方给出，不要删。
> 3. **`getBrowserState` 的 header/footer 必须调用 `buildBrowserState` helper**（见 Step 4c），原计划的 `// 复用现有的 header/footer 生成逻辑 // ...` 是空 TODO。

```typescript
import type { Page } from 'puppeteer'
import type {
  IPageController,
  ActionResult,
  BrowserState,
  ElementDetails,
  ScrollOptions,
  ScrollHorizontallyOptions,
} from '@page-agent/page-controller'
import { buildBrowserState } from '@page-agent/page-controller'

export class PuppeteerController implements IPageController {
  private page: Page
  private flatTree: any = null
  private simplifiedHTML = '<EMPTY>'
  private lastTimeUpdate = 0
  private isIndexed = false
  private config: PuppeteerControllerConfig

  constructor(page: Page, config: PuppeteerControllerConfig = {}) {
    this.page = page
    this.config = config
    this.initDOMScripts()
  }

  // 注入 DOM 处理脚本到页面（见 Step 4d 的 dom-bundle.js）
  private async initDOMScripts() {
    await this.page.evaluateOnNewDocument(dombundleScript)
  }

  async getLastUpdateTime(): Promise<number> {
    return this.lastTimeUpdate
  }

  async getBrowserState(): Promise<BrowserState> {
    // ⚠️ 必须在收集 state 前刷新 DOM 树：
    // - PageController.getBrowserState()（PageController.ts:145）内部 await updateTree()，
    //   且 updateTree() 是唯一设置 isIndexed = true 的地方（PageController.ts:219）
    // - PageAgentCore.execute() 循环只调 getBrowserState()，从不直接调 updateTree()
    //   所以 getBrowserState() 必须自包含刷新逻辑，否则 LLM 看到过期数据 + assertIndexed() 抛错
    //
    // 高效做法：在单次 page.evaluate 中完成 "刷新 + 收集"，避免 3 次 round-trip
    this.lastTimeUpdate = Date.now()

    const { url, title, pageInfo, simplifiedHTML } = await this.page.evaluate(() => {
      // 一并更新 DOM 树（在页面上下文内重建 selectorMap / simplifiedHTML）
      const simplifiedHTML = window.__pageAgentUpdateTree()
      return {
        url: window.location.href,
        title: document.title,
        pageInfo: window.__pageAgentGetPageInfo(),   // 由 dom-bundle 暴露
        simplifiedHTML,
      }
    })

    this.simplifiedHTML = simplifiedHTML
    this.isIndexed = true   // 标记索引已建立，后续 clickElement 等不再被 assertIndexed() 拦截

    // 复用 Step 4c 抽出的纯函数 helper（与 PageController 共用同一套 header/footer 拼接）
    return buildBrowserState({
      url,
      title,
      pageInfo,
      simplifiedHTML,
      viewportExpansion: this.config.viewportExpansion ?? 0,
    })
  }

  async updateTree(): Promise<string> {
    this.lastTimeUpdate = Date.now()
    const result = await this.page.evaluate(async () => {
      return await window.__pageAgentUpdateTree()
    })
    this.simplifiedHTML = result
    this.isIndexed = true
    return this.simplifiedHTML
  }

  async cleanUpHighlights(): Promise<void> {
    await this.page.evaluate(() => {
      document.querySelectorAll('[__page-agent-highlight]').forEach(el => el.remove())
    })
  }

  async clickElement(index: number): Promise<ActionResult> {
    try {
      this.assertIndexed()
      await this.page.evaluate((i) => {
        const element = window.__pageAgentGetElementByIndex(i)
        if (!element) throw new Error('Element not found')
        element.click()
      }, index)
      return { success: true, message: `✅ Clicked element (${index}).` }
    } catch (error) {
      return { success: false, message: `❌ Failed to click: ${error}` }
    }
  }

  async inputText(index: number, text: string): Promise<ActionResult> {
    try {
      this.assertIndexed()
      await this.page.evaluate((params) => {
        const { index, text } = params
        const element = window.__pageAgentGetElementByIndex(index)
        if (!element) throw new Error('Element not found')
        element.click()
        element.value = text
        element.dispatchEvent(new Event('input', { bubbles: true }))
        element.dispatchEvent(new Event('change', { bubbles: true }))
      }, { index, text })
      return { success: true, message: `✅ Input text into element (${index}).` }
    } catch (error) {
      return { success: false, message: `❌ Failed to input: ${error}` }
    }
  }

  async selectOption(index: number, optionText: string): Promise<ActionResult> {
    try {
      this.assertIndexed()
      await this.page.evaluate((params) => {
        const { index, optionText } = params
        const element = window.__pageAgentGetElementByIndex(index)
        if (!element) throw new Error('Element not found')
        element.value = optionText
        element.dispatchEvent(new Event('change', { bubbles: true }))
      }, { index, optionText })
      return { success: true, message: `✅ Selected option.` }
    } catch (error) {
      return { success: false, message: `❌ Failed to select: ${error}` }
    }
  }

  async scroll(options: ScrollOptions): Promise<ActionResult> {
    try {
      const { down, numPages, pixels, index } = options
      await this.page.evaluate((params) => {
        const { down, numPages, pixels, index } = params
        const scrollAmount = (pixels ?? numPages * window.innerHeight) * (down ? 1 : -1)
        if (index !== undefined) {
          const element = window.__pageAgentGetElementByIndex(index)
          if (element) element.scrollBy({ top: scrollAmount, left: 0, behavior: 'smooth' })
        } else {
          window.scrollBy({ top: scrollAmount, left: 0, behavior: 'smooth' })
        }
      }, { down, numPages, pixels, index })
      return { success: true, message: `✅ Scrolled ${down ? 'down' : 'up'}` }
    } catch (error) {
      return { success: false, message: `❌ Failed to scroll: ${error}` }
    }
  }

  async scrollHorizontally(options: ScrollHorizontallyOptions): Promise<ActionResult> {
    try {
      const { right, pixels, index } = options
      await this.page.evaluate((params) => {
        const { right, pixels, index } = params
        const scrollAmount = pixels * (right ? 1 : -1)
        if (index !== undefined) {
          const element = window.__pageAgentGetElementByIndex(index)
          if (element) element.scrollBy({ left: scrollAmount, top: 0, behavior: 'smooth' })
        } else {
          window.scrollBy({ left: scrollAmount, top: 0, behavior: 'smooth' })
        }
      }, { right, pixels, index })
      return { success: true, message: `✅ Scrolled horizontally.` }
    } catch (error) {
      return { success: false, message: `❌ Failed to scroll: ${error}` }
    }
  }

  async executeJavascript(script: string): Promise<ActionResult> {
    try {
      const result = await this.page.evaluate(async (script) => {
        const asyncFunction = eval(`(async () => { ${script} })`)
        return await asyncFunction()
      }, script)
      return { success: true, message: `✅ Executed. Result: ${result}` }
    } catch (error) {
      return { success: false, message: `❌ Error: ${error}` }
    }
  }

  // ⚠️ 必需方法，不可省略。
  // 扩展包 RemotePageController 正是漏了 hoverElement/pressKey（靠 as any 蒙混），
  // 导致 core 的 hover_element_by_index / press_key 工具运行时报错。
  async hoverElement(index: number): Promise<ActionResult> {
    try {
      this.assertIndexed()
      // 注：直接用 page.hover('[data-page-agent-index="N"]') 依赖高亮时写入的属性；
      // 若 dom-bundle 不写该属性，应改为先 evaluate 取坐标再 page.mouse.move(x,y)。
      const coords = await this.page.evaluate((i) => {
        const element = window.__pageAgentGetElementByIndex(i)
        if (!element) return null
        const rect = element.getBoundingClientRect()
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
      }, index)
      if (!coords) throw new Error('Element not found')
      await this.page.mouse.move(coords.x, coords.y)
      return { success: true, message: `✅ Hovered element (${index})` }
    } catch (error) {
      return { success: false, message: `❌ Failed to hover: ${error}` }
    }
  }

  // ⚠️ 必需方法，不可省略（理由同上）。
  async pressKey(index: number, key: string): Promise<ActionResult> {
    try {
      this.assertIndexed()
      await this.page.evaluate((i) => {
        const element = window.__pageAgentGetElementByIndex(i)
        if (element) element.focus()
      }, index)
      await this.page.keyboard.press(key)
      return { success: true, message: `✅ Pressed ${key}.` }
    } catch (error) {
      return { success: false, message: `❌ Failed to press key: ${error}` }
    }
  }

  async queryByXpath(xpath: string): Promise<HTMLElement | null> {
    // Node 模式下无 HTMLElement 引用可返回（DOM 引用无法跨进程边界）。
    // 此方法不在 core 调用路径上，仅测试支持用。
    return null
  }

  async getElementDetails(index: number): Promise<ElementDetails> {
    this.assertIndexed()
    const details = await this.page.evaluate((index) => {
      const element = window.__pageAgentGetElementByIndex(index)
      if (!element) return null
      const rect = element.getBoundingClientRect()
      const style = window.getComputedStyle(element)
      const attributes: Record<string, string> = {}
      for (const attr of Array.from(element.attributes)) {
        attributes[attr.name] = attr.value
      }
      return {
        tagName: element.tagName.toLowerCase(),
        text: element.textContent?.trim() || '',
        value: (element as any).value ?? undefined,
        attributes,
        visible: style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0,
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      }
    }, index)
    return details
  }

  async captureScreenshot(): Promise<string> {
    return await this.page.screenshot({ encoding: 'base64' })
  }

  async showMask(): Promise<void> {
    // Puppeteer 模式不需要视觉遮罩（Node 运行无 UI）
  }

  async hideMask(): Promise<void> {
    // Puppeteer 模式不需要视觉遮罩（Node 运行无 UI）
  }

  dispose(): void {
    this.flatTree = null
    this.simplifiedHTML = '<EMPTY>'
    this.isIndexed = false
  }

  private assertIndexed(): void {
    if (!this.isIndexed) {
      throw new Error('DOM tree not indexed yet.')
    }
  }
}

export interface PuppeteerControllerConfig {
  viewportExpansion?: number
}
```

> **注意：已删除原计划的 `addEventListener`/`removeEventListener` 空实现。** 接口（Step 1）已去掉 `extends EventTarget`，故 PuppeteerController 无需任何事件方法。`PageController`（浏览器侧）仍保留 `extends EventTarget`，但那是它自己的实现细节，不构成接口契约。

**src/index.ts**:
```typescript
export { PuppeteerController } from './PuppeteerController'
```

### Step 4: 准备 DOM 处理脚本注入

> **审查修订说明（工作量被原计划严重低估）**：原计划用一段话带过，实际有 3 个硬障碍必须先解决，否则 bundle 在 Node 加载即崩或元素操作全部失效。

PuppeteerController 需要将浏览器中的 DOM 处理逻辑注入到页面上下文中。这不是"几行配置"，而是 3 个前置子任务：

#### Step 4a: 处理 `dom/index.ts` 的顶层 `window` 副作用（必须先做）

**问题**：`packages/page-controller/src/dom/index.ts:539-569` 在模块 import 时立即执行了以下代码：

```typescript
window.addEventListener('popstate', () => { cleanUpHighlights() })
window.addEventListener('hashchange', () => { cleanUpHighlights() })
window.addEventListener('beforeunload', () => { cleanUpHighlights() })
const navigation = (window as any).navigation
if (navigation && typeof navigation.addEventListener === 'function') {
  navigation.addEventListener('navigate', () => { cleanUpHighlights() })
} else {
  let currentUrl = window.location.href
  setInterval(() => { ... cleanUpHighlights() ... }, 500)   // 还会泄漏定时器
}
```

**任何包含此模块的 bundle 在 Node 里 `require`/`import` 都会立即抛 `window is not defined`**。

**修订**：把这段副作用包进守卫或显式 `init()` 函数，由调用方按需触发：

```typescript
// 方案 A：SSR 安全守卫（最小改动）
export function initNavigationListeners() {
  if (typeof window === 'undefined') return
  window.addEventListener('popstate', () => { cleanUpHighlights() })
  // ... 其余原逻辑
}

// 方案 B：自动初始化但带守卫
if (typeof window !== 'undefined') {
  // 原逻辑
}
```

推荐方案 A，让浏览器侧 `PageController` 构造时显式调用 `initNavigationListeners()`，Node 侧不调用。

#### Step 4b: 在页面上下文暴露 DOM 提取接口（必须新建）

**问题**：`InteractiveElementDomNode.ref: HTMLElement`（`dom/dom_tree/type.ts:48`）持有 DOM 引用，**无法跨 `page.evaluate` 的 JSON 序列化边界**。当前 `actions.ts:32` 的 `getElementByIndex` 直接返回 `interactiveNode.ref`——这在同进程内可行，跨进程会丢失引用。

**修订**：注入脚本必须在页面上下文内维护"索引→元素"的映射，并暴露以下接口：

```typescript
// dom-bundle.js 注入到页面后，在页面上下文执行：
// 维护模块级状态（在页面上下文内，HTMLElement 引用有效）
const __selectorMap = new Map<number, HTMLElement>()
let __currentSimplifiedHTML = '<EMPTY>'

/**
 * ⭐ 主要入口：刷新 DOM 树并重建索引映射。
 * - 是 PuppeteerController.getBrowserState() 的内部第一步
 * - 是唯一重建 __selectorMap 的地方（类比 PageController.updateTree()，PageController.ts:212-213）
 * - 必须返回 simplifiedHTML，避免再多一次 round-trip
 */
window.__pageAgentUpdateTree = function(config) {
  const flatTree = getFlatTree(config)
  const simplifiedHTML = flatTreeToString(flatTree, config?.includeAttributes, config?.keepSemanticTags)
  // 重建索引映射（在页面上下文内，引用有效）
  __selectorMap.clear()
  for (const [index, node] of getSelectorMap(flatTree)) {
    __selectorMap.set(index, node.ref)
  }
  __currentSimplifiedHTML = simplifiedHTML
  return simplifiedHTML
}

// 元素引用 getter（供 clickElement/inputText 等在 page.evaluate 内部使用）
window.__pageAgentGetElementByIndex = function(index: number): HTMLElement | null {
  return __selectorMap.get(index) ?? null
}

// 辅助 getter（仅供单独读取场景用，主路径走 __pageAgentUpdateTree 的返回值）
window.__pageAgentGetSimplifiedHTML = function(): string {
  return __currentSimplifiedHTML
}

// 页面信息 getter（对应 dom/getPageInfo.ts，在页面上下文读 window.innerWidth 等）
window.__pageAgentGetPageInfo = function() {
  return getPageInfo()
}
```

> **设计要点**：`__pageAgentUpdateTree` 是主入口，一次调用同时完成"提取 flatTree + 生成 simplifiedHTML + 重建 selectorMap"。PuppeteerController 的 `getBrowserState()` / `clickElement()` / `inputText()` 等都依赖它建立 `__selectorMap` 后才能工作。
>
> **参考实现**：`packages/extension/src/agent/RemotePageController.content.ts:22` 已做过"页面内 `new PageController`、跨边界只回传字符串"的模式，可直接借鉴。

#### Step 4c: 把 `getBrowserState()` 的 header/footer 拼接抽成纯函数

**问题**：原计划 Step 3 的 `getBrowserState()` 写了个 `// 复用现有的 header/footer 生成逻辑 // ...` 就跳过了。实际上 header/footer 的拼接逻辑是**内联**在 `PageController.getBrowserState()` 里的（`PageController.ts:139-175`，约 25 行字符串模板），依赖 `getPageInfo()`（读 `window.innerWidth` 等），**不是可复用的纯函数**。

**修订**：把这 25 行抽成纯 helper，放在 `page-controller` 里让两边共用：

```typescript
// packages/page-controller/src/browserStateBuilder.ts（新建）
import type { BrowserState } from './PageController'

export interface PageInfo {
  viewport_width: number
  viewport_height: number
  pixels_above: number
  pixels_below: number
  // ... getPageInfo() 的其余字段
}

export interface BuildBrowserStateInput {
  url: string
  title: string
  pageInfo: PageInfo
  simplifiedHTML: string
  viewportExpansion: number
}

/**
 * 从已收集的页面数据构建 BrowserState。
 * 纯函数，无 DOM 依赖 —— 浏览器侧和 Puppeteer 侧共用。
 */
export function buildBrowserState(input: BuildBrowserStateInput): BrowserState {
  const { url, title, pageInfo: pi, simplifiedHTML: content, viewportExpansion } = input
  const titleLine = `Current Page: [${title}](${url})`
  const pageInfoLine = `Page info: ${pi.viewport_width}x${pi.viewport_height}px viewport, ...`
  // ... 原 PageController.ts:149-174 的逻辑搬过来
  return { url, title, header, content, footer }
}
```

`PageController.getBrowserState()` 和 `PuppeteerController.getBrowserState()` 都调用这个 helper，各自只负责收集 `PageInfo`（浏览器侧直接读 window，Puppeteer 侧通过 `page.evaluate` 读）。

#### Step 4d: 创建注入 bundle

**创建**: `packages/puppeteer-controller/src/dom-bundle.js`

将 `packages/page-controller/src/dom/` 中的核心逻辑打包成一个可注入的脚本，包括：
- `getFlatTree()` / `flatTreeToString()` / `getSelectorMap()` / `getElementTextMap()`（`dom/index.ts`，均为无状态模块函数）
- `dom_tree/index.js`（已被 Vite 内联进 `dist/lib/page-controller.js`，证明可独立打包）

注入时暴露全局函数（见 Step 4b）：
- `window.__pageAgentUpdateTree(config)`
- `window.__pageAgentGetSimplifiedHTML()`
- `window.__pageAgentGetElementByIndex(index)`

> **打包方式建议**：复用 Vite 的 `lib` 模式单独构建一个 `dom-bundle.js`，入口写一个把上述函数挂到 `window` 上的胶水文件。注意排除 `initNavigationListeners` 的顶层副作用（Step 4a 已处理）。

### Step 5: 更新 monorepo 配置

> **审查修订说明**：原计划的 workspaces 列表与现状完全对不上——`page-controller` 重复两次，漏了已有的 `mcp` 和 `recorder`。

**修改文件**: 根 `package.json`

基于**当前现状**（9 个包：`page-controller`/`recorder`/`ui`/`llms`/`core`/`page-agent`/`mcp`/`extension`/`website`），在 `page-controller` 之后追加一行（保持拓扑序，因 `puppeteer-controller` 依赖 `page-controller`）：

```json
"workspaces": [
  "packages/page-controller",
  "packages/puppeteer-controller",
  "packages/recorder",
  "packages/ui",
  "packages/llms",
  "packages/core",
  "packages/page-agent",
  "packages/mcp",
  "packages/extension",
  "packages/website"
]
```

### Step 6: 使用示例

#### 浏览器模式（现有方式，无需改动）

```typescript
import { PageAgent } from 'page-agent'

const agent = new PageAgent({
  model: 'qwen3.5-plus',
  baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  apiKey: 'YOUR_API_KEY',
})

await agent.execute('填写表单并提交')
```

#### Node.js 模式

```typescript
import puppeteer from 'puppeteer'
import { PuppeteerController } from '@page-agent/puppeteer-controller'
import { PageAgentCore } from '@page-agent/core'

async function runAgent() {
  const browser = await puppeteer.launch({ headless: false })
  const page = await browser.newPage()
  await page.goto('https://example.com/form')

  const controller = new PuppeteerController(page)

  const agent = new PageAgentCore({
    model: 'qwen3.5-plus',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKey: 'YOUR_API_KEY',
    pageController: controller,
    maxSteps: 50,
    language: 'zh-CN',
  })

  const result = await agent.execute('填写表单并提交')
  console.log('执行结果:', result)

  await browser.close()
}

runAgent()
```

## 关键文件

### 新建文件
- `packages/page-controller/src/IPageController.ts` - 接口定义（仅声明 + re-export 已有类型）
- `packages/page-controller/src/browserStateBuilder.ts` - 抽出的纯函数 helper（Step 4c）
- `packages/puppeteer-controller/package.json` - 新包配置
- `packages/puppeteer-controller/src/PuppeteerController.ts` - Puppeteer 实现
- `packages/puppeteer-controller/src/index.ts` - 导出
- `packages/puppeteer-controller/src/dom-bundle.js` - DOM 处理脚本（注入页面用，Step 4d）

### 修改文件
- `packages/page-controller/src/PageController.ts` - 补 `export ActionResult`、新增两个 Scroll 命名接口并回填签名、加 `export * from './IPageController'`、`implements IPageController`、`getBrowserState` 改调 `buildBrowserState` helper
- `packages/page-controller/src/dom/index.ts` - 把顶层 `window.addEventListener`/`setInterval` 副作用包进 `initNavigationListeners()`（Step 4a）
- `packages/core/src/PageAgentCore.ts` - 使用 `IPageController` 接口类型
- 根 `package.json` - 添加 `puppeteer-controller` workspace（基于现状列表）

## 验证步骤

1. **编译检查**: 运行 `npm run typecheck` 确保类型正确
2. **浏览器模式回归测试**: 确保现有功能不受影响（重点验证 `scroll`/`scrollHorizontally` 签名回填、`ActionResult` 导出、`getBrowserState` 改调 helper 后行为不变）
3. **Node.js 模式端到端测试**: 编写简单用例验证 puppeteer 模式（点击/输入/滚动/取状态）
4. **接口完整性检查**: 对照下方"14 方法清单"，确认 PuppeteerController 未漏任何必需方法（尤其 `hoverElement`/`pressKey`）
5. **与 RemotePageController 的行为对比测试（新增）**: 用扩展的 `RemotePageController` 作为参考实现，在同一页面上对比 `getBrowserState().content` 字符串是否逐字符相等——它已定义"跨边界调用 PageController"的同构契约，是验证一致性的最直接参照

### core 依赖的 14 个方法清单（全部必需）

下表是 `PageAgentCore` + `core/src/tools/index.ts` 实际调用的全部方法，PuppeteerController 必须**完整实现**，不可遗漏：

| 方法 | 调用点 |
|------|--------|
| `getLastUpdateTime` | `tools/index.ts` wait 工具 |
| `getBrowserState` | `PageAgentCore.ts`（observe 步骤、getPageStateText） |
| `clickElement` | `tools/index.ts` click_element_by_index |
| `inputText` | `tools/index.ts` input_text |
| `selectOption` | `tools/index.ts` select_dropdown_option |
| `scroll` | `tools/index.ts` scroll |
| `scrollHorizontally` | `tools/index.ts` scroll_horizontally |
| `executeJavascript` | `tools/index.ts` execute_javascript |
| `hoverElement` | `tools/index.ts` hover_element_by_index |
| `pressKey` | `tools/index.ts` press_key |
| `showMask` | `PageAgentCore.ts` execute 启动 |
| `hideMask` | `PageAgentCore.ts` stop/onDone |
| `cleanUpHighlights` | `PageAgentCore.ts` stop/onDone |
| `dispose` | `PageAgentCore.ts` dispose |

> `queryByXpath`/`getElementDetails`/`captureScreenshot`/`findElementIndex`/`updateTree` **不在** core 调用路径上，接口标为可选（见 Step 1b）。

## 向后兼容性

- 现有代码无需修改运行时行为
- 浏览器模式完全不受影响（`PageAgent` 仍走 `new PageController`）
- core 用的是 `import type`（`PageAgentCore.ts:7`），改成接口类型是**纯类型层重构**，不影响运行时
- 只在类型定义层面引入接口，`PageController` 的实现逻辑不变（仅 `getBrowserState` 内部改调抽出的 helper，输出等价）

## 技术要点

1. **DOM 逻辑注入（见 Step 4）**: 需要解决三个硬障碍——顶层 `window` 副作用（Step 4a）、`ref` 跨 `page.evaluate` 边界丢失（Step 4b）、header/footer 拼接未抽出（Step 4c）
2. **元素索引映射**: 索引→元素的映射必须维护在**页面上下文内**（`window.__pageAgentGetElementByIndex`），不能跨进程持有 `HTMLElement` 引用
3. **事件处理**: 接口不强求 `EventTarget`；Node 模式无 UI，不需要事件系统（core 从不调用 `addEventListener`）
4. **Mask 操作**: Puppeteer 模式下 `showMask`/`hideMask` 为空实现（服务端运行无需视觉反馈）
5. **参考实现**: 扩展包的 `RemotePageController`（`packages/extension/src/agent/RemotePageController.ts`）是现成的同构实现，可借鉴其"页面内 `new PageController`、跨边界只回传字符串"模式

## 与 `packages/mcp/` 的关系（原计划未提及）

`packages/mcp/`（`@page-agent/mcp`，1.8.2）已存在，提供 Node 侧 MCP server（`execute_task`/`get_status`/`stop_task`）。但它**不驱动浏览器**——靠用户已装的 Chrome 扩展 + WebSocket 桥（`hub-bridge.js` + `launcher.html`）。

Puppeteer 模式与之**目标重叠、实现互补**：

- **目标层**：都把 page-agent 暴露给 AI 客户端做服务端/CI 自动化
- **实现层**：Puppeteer 模式会**绕过**扩展的 hub-tab 通道，用 Node 自己持有的浏览器实例（可 headless、可编程控制）

**待决策（建议在实现前明确）**：

- **选项 A（替代）**：让 MCP server 内部改用 `PuppeteerController`，废弃 `hub-bridge.js`/`launcher.html`。优点是去掉对扩展的依赖；缺点是失去用户自有 Chrome profile 的会话复用。
- **选项 B（共存）**：两套传输并存，MCP 包暴露 `transport: 'extension' | 'puppeteer'` 选项。改动小，但维护两套通道。

无论哪种，本次 Puppeteer 包的交付**不阻塞** MCP 包——`@page-agent/puppeteer-controller` 作为独立包先落地，MCP 侧的集成作为后续 issue 跟进。

