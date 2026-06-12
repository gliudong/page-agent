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

**新建文件**: `packages/page-controller/src/IPageController.ts`

```typescript
export interface IPageController extends EventTarget {
  // 状态查询
  getCurrentUrl(): Promise<string>
  getLastUpdateTime(): Promise<number>
  getBrowserState(): Promise<BrowserState>

  // DOM 树操作
  updateTree(): Promise<string>
  cleanUpHighlights(): Promise<void>

  // 元素操作
  clickElement(index: number): Promise<ActionResult>
  inputText(index: number, text: string): Promise<ActionResult>
  selectOption(index: number, optionText: string): Promise<ActionResult>
  scroll(options: ScrollOptions): Promise<ActionResult>
  scrollHorizontally(options: ScrollHorizontallyOptions): Promise<ActionResult>
  executeJavascript(script: string): Promise<ActionResult>
  hoverElement(index: number): Promise<ActionResult>
  pressKey(index: number, key: string): Promise<ActionResult>

  // 测试支持
  queryByXpath(xpath: string): Promise<HTMLElement | null>
  getElementDetails(index: number): Promise<ElementDetails>
  captureScreenshot(): Promise<string>

  // Mask 操作
  showMask(): Promise<void>
  hideMask(): Promise<void>

  // 生命周期
  dispose(): void
}

// 共享类型定义
export interface ActionResult {
  success: boolean
  message: string
}

export interface BrowserState {
  url: string
  title: string
  header: string
  content: string
  footer: string
}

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

export interface ElementDetails {
  tagName: string
  text: string
  value?: string
  attributes: Record<string, string>
  visible: boolean
  rect: { x: number; y: number; width: number; height: number }
}
```

**修改文件**: `packages/page-controller/src/index.ts`

```typescript
export * from './IPageController'
export * from './PageController'
```

**修改文件**: `packages/page-controller/src/PageController.ts`

```typescript
import type { IPageController } from './IPageController'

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

export class PuppeteerController implements IPageController {
  private page: Page
  private flatTree: any = null
  private selectorMap = new Map<number, any>()
  private elementTextMap = new Map<number, string>()
  private simplifiedHTML = '<EMPTY>'
  private lastTimeUpdate = 0
  private isIndexed = false

  constructor(page: Page, config = {}) {
    this.page = page
    this.initDOMScripts()
  }

  // 注入 DOM 处理脚本到页面
  private async initDOMScripts() {
    await this.page.evaluateOnNewDocument(() => {
      // 注入 page-controller 中的 DOM 处理逻辑
      // 将 packages/page-controller/src/dom/ 中的逻辑打包注入
    })
  }

  async getCurrentUrl(): Promise<string> {
    return this.page.url()
  }

  async getLastUpdateTime(): Promise<number> {
    return this.lastTimeUpdate
  }

  async getBrowserState(): Promise<BrowserState> {
    // 在页面上下文中获取状态
    const result = await this.page.evaluate(async () => {
      const url = window.location.href
      const title = document.title
      const simplifiedHTML = await window.__pageAgentGetSimplifiedHTML()
      return { url, title, simplifiedHTML }
    })

    // 复用现有的 header/footer 生成逻辑
    // ...

    return {
      url: result.url,
      title: result.title,
      header,
      content: this.simplifiedHTML,
      footer,
    }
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

  async hoverElement(index: number): Promise<ActionResult> {
    try {
      this.assertIndexed()
      await this.page.hover(`[data-page-agent-index="${index}"]`)
      return { success: true, message: `✅ Hovered element (${index})` }
    } catch (error) {
      return { success: false, message: `❌ Failed to hover: ${error}` }
    }
  }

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
    // Puppeteer 模式下返回 null（浏览器特有）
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
    // Puppeteer 模式不需要视觉遮罩
  }

  async hideMask(): Promise<void> {
    // Puppeteer 模式不需要视觉遮罩
  }

  dispose(): void {
    this.flatTree = null
    this.selectorMap.clear()
    this.elementTextMap.clear()
    this.simplifiedHTML = '<EMPTY>'
    this.isIndexed = false
  }

  private assertIndexed(): void {
    if (!this.isIndexed) {
      throw new Error('DOM tree not indexed yet.')
    }
  }

  // 事件支持（简化版）
  addEventListener(type: string, listener: EventListener): void {}
  removeEventListener(type: string, listener: EventListener): void {}
}

export type { PuppeteerControllerConfig }
```

**src/index.ts**:
```typescript
export { PuppeteerController } from './PuppeteerController'
```

### Step 4: 准备 DOM 处理脚本注入

PuppeteerController 需要将浏览器中的 DOM 处理逻辑注入到页面上下文中。

**创建**: `packages/puppeteer-controller/src/dom-bundle.js`

将 `packages/page-controller/src/dom/` 中的核心逻辑打包成一个可注入的脚本，包括：
- `getFlatTree()`
- `flatTreeToString()`
- `getSelectorMap()`
- `getElementTextMap()`

注入时暴露全局函数：
- `window.__pageAgentUpdateTree()`
- `window.__pageAgentGetSimplifiedHTML()`
- `window.__pageAgentGetElementByIndex()`

### Step 5: 更新 monorepo 配置

**修改文件**: `package.json`

在 `workspaces` 中添加：
```json
"workspaces": [
  "packages/core",
  "packages/page-controller",
  "packages/puppeteer-controller",  // 新增
  "packages/llms",
  "packages/page-controller",
  "packages/ui",
  "packages/page-agent",
  "packages/extension",
  "packages/website",
  "packages/recorder"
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
- `packages/page-controller/src/IPageController.ts` - 接口定义
- `packages/puppeteer-controller/package.json` - 新包配置
- `packages/puppeteer-controller/src/PuppeteerController.ts` - Puppeteer 实现
- `packages/puppeteer-controller/src/index.ts` - 导出
- `packages/puppeteer-controller/src/dom-bundle.js` - DOM 处理脚本

### 修改文件
- `packages/page-controller/src/index.ts` - 导出接口
- `packages/page-controller/src/PageController.ts` - 实现接口
- `packages/core/src/PageAgentCore.ts` - 使用接口类型
- `package.json` - 添加新 workspace

## 验证步骤

1. **编译检查**: 运行 `npm run typecheck` 确保类型正确
2. **浏览器模式测试**: 确保现有功能不受影响
3. **Node.js 模式测试**: 编写简单的端到端测试验证 puppeteer 模式
4. **接口一致性**: 验证两种模式对同一任务的行为一致性

## 向后兼容性

- 现有代码无需修改
- 浏览器模式完全不受影响
- 只在类型定义层面引入接口，实现类无需改动

## 技术要点

1. **DOM 逻辑注入**: 需要将浏览器中的 DOM 处理逻辑打包并注入到 puppeteer 页面上下文
2. **元素索引映射**: 维护索引到 DOM 元素的映射，确保两种模式下索引系统一致
3. **事件处理**: PuppeteerController 可以实现简化的事件系统（因为 Node.js 模式不需要 UI 反馈）
4. **Mask 操作**: Puppeteer 模式下 mask 操作为空实现（服务端运行无需视觉反馈）
