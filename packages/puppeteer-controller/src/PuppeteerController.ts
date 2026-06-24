/**
 * PuppeteerController — Node.js implementation of {@link IPageController}
 * backed by a Puppeteer `Page`.
 *
 * Architecture:
 * - A prebuilt IIFE bundle (`dom-bundle.js` from @page-agent/page-controller)
 *   is read once at construction and re-injected on every navigation via
 *   `page.evaluateOnNewDocument`. Inside the page context it exposes
 *   `window.__pageAgent*` helpers (updateTree / getElementByIndex /
 *   getPageInfo / getSimplifiedHTML).
 * - All element operations (click/input/scroll/...) execute *inside*
 *   `page.evaluate`, never crossing the boundary with an `HTMLElement`
 *   reference. Only plain JSON / strings come back.
 * - `getBrowserState()` refreshes the tree and assembles header/footer via
 *   the shared `buildBrowserState` helper, so the LLM-visible text matches
 *   the browser-side `PageController` byte-for-byte.
 *
 * @see docs/puppeteer-hybrid-architecture.md
 */
import type {
  ActionResult,
  BrowserState,
  ElementDetails,
  IPageController,
  ScrollHorizontallyOptions,
  ScrollOptions,
} from '@page-agent/page-controller'
import { buildBrowserState } from '@page-agent/page-controller'
// Build artifact: single-file IIFE that installs window.__pageAgent*.
// Exposed via the "./dom-bundle-path" subpath in page-controller's package.json.
// The path resolves to a .js file — importing it with a default import yields
// its resolved path string (node-style asset path).
import domBundlePath from '@page-agent/page-controller/dom-bundle-path'
import { readFileSync } from 'node:fs'
import type { KeyInput, Page } from 'puppeteer'

export interface PuppeteerControllerConfig {
  /**
   * Same semantics as PageControllerConfig.viewportExpansion:
   * -1 = full page, 0 = viewport only, positive = expand by N pixels.
   * Forwarded into the in-page `__pageAgentUpdateTree` call.
   */
  viewportExpansion?: number
  /**
   * Override the path to the dom-bundle.js IIFE (testing/diagnostics).
   * Defaults to the path resolved from `@page-agent/page-controller/dom-bundle-path`.
   */
  domBundlePath?: string
}

export class PuppeteerController implements IPageController {
  private page: Page
  private config: PuppeteerControllerConfig
  /** IIFE bundle source, read once and reused across navigations. */
  private domBundleScript: string

  /** Mirrors PageController.simplifiedHTML — last extracted content. */
  private simplifiedHTML = '<EMPTY>'
  private lastTimeUpdate = 0
  /**
   * Whether the in-page selector map has been built at least once.
   * Mirrors PageController.isIndexed — guards assertIndexed().
   */
  private isIndexed = false

  constructor(page: Page, config: PuppeteerControllerConfig = {}) {
    this.page = page
    this.config = config
    const bundlePath = config.domBundlePath ?? (domBundlePath as unknown as string)
    this.domBundleScript = readFileSync(bundlePath, 'utf-8')
    // Kick off registration of the DOM bundle. Callers that navigate
    // immediately after construction MUST await `init()` to guarantee the
    // script is registered before `page.goto` runs — otherwise the first
    // page can load without `window.__pageAgent*` installed, causing
    // `__pageAgentUpdateTree is not a function` on the first observation.
    // We do NOT block the constructor itself (some callers construct lazily).
    void this.initDOMScripts()
  }

  /**
   * Inject the DOM bundle so `window.__pageAgent*` are available after every
   * navigation. Using `evaluateOnNewDocument` (vs. `addScriptTag`) means SPAs
   * and link clicks keep working without manual re-injection.
   */
  private async initDOMScripts(): Promise<void> {
    await this.page.evaluateOnNewDocument(this.domBundleScript)
  }

  /**
   * Ensure the DOM bundle is registered AND installed in the current document.
   *
   * `evaluateOnNewDocument` only fires on the *next* navigation — it does not
   * touch the currently-loaded page. So if the page is already loaded (or in
   * case the constructor's fire-and-forget registration lost the race with a
   * concurrent `page.goto`), we additionally `evaluate` the bundle directly.
   *
   * Safe to call multiple times; idempotent (re-assigns the same helpers).
   *
   * Callers that navigate right after construction should `await controller.init()`
   * before `page.goto(...)` to guarantee helpers are present on the first page.
   */
  async init(): Promise<void> {
    // 1. Ensure registration is in place for future navigations.
    await this.initDOMScripts()
    // 2. Ensure the CURRENT document has the helpers too. If the page has no
    //    main document yet (just opened), evaluate may throw — ignore that.
    try {
      await this.page.evaluate(this.domBundleScript)
    } catch {
      /* page not ready yet — will be covered by evaluateOnNewDocument on goto */
    }
  }

  /**
   * Lazy guard used by getBrowserState() and other in-page calls: if the
   * `__pageAgentUpdateTree` helper is missing from the current document,
   * inject the bundle before proceeding. Cheap when helpers already exist
   * (one tiny round-trip that returns immediately).
   */
  private async ensureHelpers(): Promise<void> {
    const present = await this.page
      .evaluate(() => typeof (window as any).__pageAgentUpdateTree === 'function')
      .catch(() => false)
    if (!present) {
      await this.init()
    }
  }

  // ===== Required: state queries =====

  async getLastUpdateTime(): Promise<number> {
    return this.lastTimeUpdate
  }

  async getBrowserState(): Promise<BrowserState> {
    // ⚠️ Must refresh the DOM tree before collecting state — mirrors
    // PageController.getBrowserState() which awaits updateTree() internally.
    // PageAgentCore.execute() only ever calls getBrowserState(), never
    // updateTree() directly, so this method must be self-contained.
    //
    // Single page.evaluate: refresh + collect, avoiding 3 round-trips.
    this.lastTimeUpdate = Date.now()

    const viewportExpansion = this.config.viewportExpansion ?? 0

    // Defensive: if the helpers are missing (e.g. evaluateOnNewDocument lost
    // a race, or a navigation happened between init and here), re-inject the
    // bundle into the current document before calling it.
    await this.ensureHelpers()

    const collected = await this.page.evaluate((ve) => {
      // Rebuild selectorMap + simplifiedHTML inside the page in one shot.
      const simplifiedHTML = (window as any).__pageAgentUpdateTree({
        viewportExpansion: ve,
      })
      return {
        url: window.location.href,
        title: document.title,
        pageInfo: (window as any).__pageAgentGetPageInfo(),
        simplifiedHTML,
      }
    }, viewportExpansion)

    this.simplifiedHTML = collected.simplifiedHTML
    // Mark indexed — subsequent click/input/etc. won't be blocked by assertIndexed().
    this.isIndexed = true

    return buildBrowserState({
      url: collected.url,
      title: collected.title,
      pageInfo: collected.pageInfo,
      simplifiedHTML: collected.simplifiedHTML,
      viewportExpansion,
    })
  }

  // ===== Required: element operations =====

  async clickElement(index: number): Promise<ActionResult> {
    try {
      this.assertIndexed()
      await this.page.evaluate((i) => {
        const element = (window as any).__pageAgentGetElementByIndex(i)
        if (!element) throw new Error(`Element not found at index ${i}`)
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
      await this.page.evaluate(
        (params) => {
          const { index, text } = params
          const element = (window as any).__pageAgentGetElementByIndex(index)
          if (!element) throw new Error(`Element not found at index ${index}`)
          element.click()
          element.value = text
          element.dispatchEvent(new Event('input', { bubbles: true }))
          element.dispatchEvent(new Event('change', { bubbles: true }))
        },
        { index, text }
      )
      return { success: true, message: `✅ Input text into element (${index}).` }
    } catch (error) {
      return { success: false, message: `❌ Failed to input: ${error}` }
    }
  }

  async selectOption(index: number, optionText: string): Promise<ActionResult> {
    try {
      this.assertIndexed()
      await this.page.evaluate(
        (params) => {
          const { index, optionText } = params
          const element = (window as any).__pageAgentGetElementByIndex(index)
          if (!element) throw new Error(`Element not found at index ${index}`)
          element.value = optionText
          element.dispatchEvent(new Event('change', { bubbles: true }))
        },
        { index, optionText }
      )
      return { success: true, message: `✅ Selected option.` }
    } catch (error) {
      return { success: false, message: `❌ Failed to select: ${error}` }
    }
  }

  async scroll(options: ScrollOptions): Promise<ActionResult> {
    try {
      const { down, numPages, pixels, index } = options
      await this.page.evaluate(
        (params) => {
          const { down, numPages, pixels, index } = params
          const amount = (pixels ?? numPages * window.innerHeight) * (down ? 1 : -1)
          if (index !== undefined && index !== null) {
            const element = (window as any).__pageAgentGetElementByIndex(index)
            if (element) element.scrollBy({ top: amount, left: 0, behavior: 'smooth' })
          } else {
            window.scrollBy({ top: amount, left: 0, behavior: 'smooth' })
          }
        },
        { down, numPages, pixels, index }
      )
      return { success: true, message: `✅ Scrolled ${down ? 'down' : 'up'}.` }
    } catch (error) {
      return { success: false, message: `❌ Failed to scroll: ${error}` }
    }
  }

  async scrollHorizontally(options: ScrollHorizontallyOptions): Promise<ActionResult> {
    try {
      const { right, pixels, index } = options
      await this.page.evaluate(
        (params) => {
          const { right, pixels, index } = params
          const amount = pixels * (right ? 1 : -1)
          if (index !== undefined && index !== null) {
            const element = (window as any).__pageAgentGetElementByIndex(index)
            if (element) element.scrollBy({ left: amount, top: 0, behavior: 'smooth' })
          } else {
            window.scrollBy({ left: amount, top: 0, behavior: 'smooth' })
          }
        },
        { right, pixels, index }
      )
      return { success: true, message: `✅ Scrolled horizontally.` }
    } catch (error) {
      return { success: false, message: `❌ Failed to scroll horizontally: ${error}` }
    }
  }

  async executeJavascript(script: string): Promise<ActionResult> {
    try {
      const result = await this.page.evaluate(async (src) => {
        const fn = eval(`(async () => { ${src} })`)
        return await fn()
      }, script)
      return { success: true, message: `✅ Executed. Result: ${result}` }
    } catch (error) {
      return { success: false, message: `❌ Error: ${error}` }
    }
  }

  // ⚠️ Required, do NOT omit. The extension's RemotePageController forgot
  // hoverElement/pressKey (hidden by `as any`), which made the
  // hover_element_by_index / press_key tools crash at runtime.
  async hoverElement(index: number): Promise<ActionResult> {
    try {
      this.assertIndexed()
      const coords = await this.page.evaluate((i) => {
        const element = (window as any).__pageAgentGetElementByIndex(i)
        if (!element) return null
        const rect = element.getBoundingClientRect()
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
      }, index)
      if (!coords) throw new Error(`Element not found at index ${index}`)
      await this.page.mouse.move(coords.x, coords.y)
      return { success: true, message: `✅ Hovered element (${index}).` }
    } catch (error) {
      return { success: false, message: `❌ Failed to hover: ${error}` }
    }
  }

  async pressKey(index: number, key: string): Promise<ActionResult> {
    try {
      this.assertIndexed()
      await this.page.evaluate((i) => {
        const element = (window as any).__pageAgentGetElementByIndex(i)
        if (element) element.focus()
      }, index)
      // `key` originates from the LLM (e.g. "Enter", "ArrowDown") as a free-form
      // string; puppeteer's KeyInput is a string union, so we cast rather than
      // restrict the input. Invalid keys surface as a runtime error, caught below.
      await this.page.keyboard.press(key as KeyInput)
      return { success: true, message: `✅ Pressed ${key}.` }
    } catch (error) {
      return { success: false, message: `❌ Failed to press key: ${error}` }
    }
  }

  // ===== Required: mask / cleanup / lifecycle =====
  //
  // Puppeteer mode runs headless / server-side, so there is no visual mask.
  // These are intentional no-ops that still satisfy the IPageController contract.

  async showMask(): Promise<void> {
    /* no-op: no UI in Node mode */
  }

  async hideMask(): Promise<void> {
    /* no-op: no UI in Node mode */
  }

  async cleanUpHighlights(): Promise<void> {
    try {
      await this.page.evaluate(() => {
        document
          .querySelectorAll('[__pageAgentHighlight], [data-page-agent-highlight]')
          .forEach((el) => el.remove())
      })
    } catch {
      // Page may be detached/closed — nothing to clean up.
    }
  }

  dispose(): void {
    this.simplifiedHTML = '<EMPTY>'
    this.isIndexed = false
    // Note: we do NOT close the page/browser here. The caller owns the
    // puppeteer instance and is responsible for browser.close().
  }

  // ===== Optional (test/inspection helpers) =====

  async updateTree(): Promise<string> {
    this.lastTimeUpdate = Date.now()
    const result = await this.page.evaluate((ve) => {
      return (window as any).__pageAgentUpdateTree({ viewportExpansion: ve })
    }, this.config.viewportExpansion ?? 0)
    this.simplifiedHTML = result
    this.isIndexed = true
    return this.simplifiedHTML
  }

  /**
   * Node mode cannot return a live HTMLElement across the process boundary.
   * Returns null — not on the core call path, only used by tests.
   */
  async queryByXpath(_xpath: string): Promise<HTMLElement | null> {
    return null
  }

  async getElementDetails(index: number): Promise<ElementDetails> {
    this.assertIndexed()
    const details = await this.page.evaluate((i) => {
      const element = (window as any).__pageAgentGetElementByIndex(i)
      if (!element) throw new Error(`Element not found at index ${i}`)
      const rect = element.getBoundingClientRect()
      const style = window.getComputedStyle(element)
      const attributes: Record<string, string> = {}
      for (const attr of Array.from(element.attributes) as Attr[]) {
        attributes[attr.name] = attr.value
      }
      return {
        tagName: element.tagName.toLowerCase(),
        text: element.textContent?.trim() || '',
        value: element.value ?? undefined,
        attributes,
        visible:
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          rect.width > 0 &&
          rect.height > 0,
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      }
    }, index)
    return details as ElementDetails
  }

  async captureScreenshot(): Promise<string> {
    return await this.page.screenshot({ encoding: 'base64' })
  }

  // ===== Internal =====

  private assertIndexed(): void {
    if (!this.isIndexed) {
      throw new Error('DOM tree not indexed yet. Call getBrowserState() first.')
    }
  }
}
