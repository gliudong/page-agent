/**
 * Copyright (C) 2025 Alibaba Group Holding Limited
 * All rights reserved.
 *
 * PageController - Manages DOM operations and element interactions.
 * Designed to be independent of LLM and can be tested in unit tests.
 * All public methods are async for potential remote calling support.
 */
import type { IPageController } from './IPageController'
import {
  clickElement,
  getElementByIndex,
  inputTextElement,
  scrollHorizontally,
  scrollIntoViewIfNeeded,
  scrollVertically,
  selectOptionElement,
} from './actions'
import { buildBrowserState } from './browserStateBuilder'
import * as dom from './dom'
import type { FlatDomTree, InteractiveElementDomNode } from './dom/dom_tree/type'
import { getPageInfo } from './dom/getPageInfo'
import { patchReact } from './patches/react'
import { isAnchorElement } from './utils'

/**
 * Configuration for PageController
 */
export interface PageControllerConfig extends dom.DomConfig {
  /** Enable visual mask overlay during operations (default: false) */
  enableMask?: boolean
}

/**
 * Structured browser state for LLM consumption
 */
export interface BrowserState {
  url: string
  title: string
  /** Page info + scroll position hint (e.g. "Page info: 1920x1080px...\n[Start of page]") */
  header: string
  /** Simplified HTML of interactive elements */
  content: string
  /** Page footer hint (e.g. "... 300 pixels below ..." or "[End of page]") */
  footer: string
}

export interface ActionResult {
  success: boolean
  message: string
}

export interface ElementDetails {
  tagName: string
  text: string
  value?: string
  attributes: Record<string, string>
  visible: boolean
  rect: { x: number; y: number; width: number; height: number }
}

/**
 * Options for vertical scrolling.
 * Shared between PageController and PuppeteerController (see IPageController).
 */
export interface ScrollOptions {
  down: boolean
  numPages: number
  pixels?: number
  index?: number
}

/**
 * Options for horizontal scrolling.
 * Shared between PageController and PuppeteerController (see IPageController).
 */
export interface ScrollHorizontallyOptions {
  right: boolean
  pixels: number
  index?: number
}

/**
 * PageController manages DOM state and element interactions.
 * It provides async methods for all DOM operations, keeping state isolated.
 *
 * @lifecycle
 * - beforeUpdate: Emitted before the DOM tree is updated.
 * - afterUpdate: Emitted after the DOM tree is updated.
 */
export class PageController extends EventTarget implements IPageController {
  private config: PageControllerConfig

  /** Corresponds to eval_page in browser-use */
  private flatTree: FlatDomTree | null = null

  /**
   * All highlighted index-mapped interactive elements
   * Corresponds to DOMState.selector_map in browser-use
   */
  private selectorMap = new Map<number, InteractiveElementDomNode>()

  /** Index -> element text description mapping */
  private elementTextMap = new Map<number, string>()

  /**
   * Simplified HTML for LLM consumption.
   * Corresponds to clickable_elements_to_string in browser-use
   */
  private simplifiedHTML = '<EMPTY>'

  /** last time the tree was updated */
  private lastTimeUpdate = 0

  /** Whether the tree has been indexed at least once */
  private isIndexed = false

  /** Visual mask overlay for blocking user interaction during automation */
  private mask: InstanceType<typeof import('./mask/SimulatorMask').SimulatorMask> | null = null
  private maskReady: Promise<void> | null = null

  constructor(config: PageControllerConfig = {}) {
    super()

    this.config = config

    patchReact(this)

    // Register URL-change listeners that clean up highlights on navigation.
    // Extracted into initNavigationListeners() (see dom/index.ts) so the dom-bundle
    // injection entry can omit it for the Node/Puppeteer path.
    dom.initNavigationListeners()

    if (config.enableMask) this.initMask()
  }

  /**
   * Initialize mask asynchronously (dynamic import to avoid CSS loading in Node)
   */
  initMask() {
    if (this.maskReady !== null) return
    this.maskReady = (async () => {
      const { SimulatorMask } = await import('./mask/SimulatorMask')
      this.mask = new SimulatorMask()
    })()
  }
  // ======= State Queries =======

  /**
   * Get current page URL
   */
  async getCurrentUrl(): Promise<string> {
    return window.location.href
  }

  /**
   * Get last tree update timestamp
   */
  async getLastUpdateTime(): Promise<number> {
    return this.lastTimeUpdate
  }

  /**
   * Get structured browser state for LLM consumption.
   * Automatically calls updateTree() to refresh the DOM state.
   */
  async getBrowserState(): Promise<BrowserState> {
    const url = window.location.href
    const title = document.title
    const pageInfo = getPageInfo()
    const viewportExpansion = dom.resolveViewportExpansion(this.config.viewportExpansion)

    await this.updateTree()

    const content = this.simplifiedHTML

    // Delegate header/footer assembly to the shared pure helper
    // (same logic is reused by PuppeteerController via buildBrowserState).
    return buildBrowserState({
      url,
      title,
      pageInfo,
      simplifiedHTML: content,
      viewportExpansion,
    })
  }

  // ======= DOM Tree Operations =======

  /**
   * Update DOM tree, returns simplified HTML for LLM.
   * This is the main method to refresh the page state.
   * Automatically bypasses mask during DOM extraction if enabled.
   */
  async updateTree(): Promise<string> {
    this.dispatchEvent(new Event('beforeUpdate'))

    this.lastTimeUpdate = Date.now()

    // Temporarily bypass mask to allow DOM extraction
    if (this.mask) {
      this.mask.wrapper.style.pointerEvents = 'none'
    }

    dom.cleanUpHighlights()

    const blacklist = [
      ...(this.config.interactiveBlacklist || []),
      ...Array.from(document.querySelectorAll('[data-page-agent-not-interactive]')),
    ]

    this.flatTree = dom.getFlatTree({
      ...this.config,
      interactiveBlacklist: blacklist,
    })

    this.simplifiedHTML = dom.flatTreeToString(
      this.flatTree,
      this.config.includeAttributes,
      this.config.keepSemanticTags
    )

    this.selectorMap.clear()
    this.selectorMap = dom.getSelectorMap(this.flatTree)

    this.elementTextMap.clear()
    this.elementTextMap = dom.getElementTextMap(this.simplifiedHTML)

    // Mark as indexed - now element actions are allowed
    this.isIndexed = true

    // Restore mask blocking
    if (this.mask) {
      this.mask.wrapper.style.pointerEvents = 'auto'
    }

    this.dispatchEvent(new Event('afterUpdate'))

    return this.simplifiedHTML
  }

  /**
   * Clean up all element highlights
   */
  async cleanUpHighlights(): Promise<void> {
    console.log('[PageController] cleanUpHighlights')
    dom.cleanUpHighlights()
  }

  // ======= Element Actions =======

  /**
   * Ensure the tree has been indexed before any index-based operation.
   * Throws if updateTree() hasn't been called yet.
   */
  private assertIndexed(): void {
    if (!this.isIndexed) {
      throw new Error('DOM tree not indexed yet. Can not perform actions on elements.')
    }
  }

  /**
   * Click element by index
   */
  async clickElement(index: number): Promise<ActionResult> {
    try {
      this.assertIndexed()
      const element = getElementByIndex(this.selectorMap, index)
      const elemText = this.elementTextMap.get(index)
      await clickElement(element)

      // Handle links that open in new tabs
      if (isAnchorElement(element) && element.target === '_blank') {
        return {
          success: true,
          message: `✅ Clicked element (${elemText ?? index}). ⚠️ Link opened in a new tab.`,
        }
      }

      return {
        success: true,
        message: `✅ Clicked element (${elemText ?? index}).`,
      }
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to click element: ${error}`,
      }
    }
  }

  /**
   * Input text into element by index
   */
  async inputText(index: number, text: string): Promise<ActionResult> {
    try {
      this.assertIndexed()
      const element = getElementByIndex(this.selectorMap, index)
      const elemText = this.elementTextMap.get(index)
      await inputTextElement(element, text)

      return {
        success: true,
        message: `✅ Input text (${text}) into element (${elemText ?? index}).`,
      }
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to input text: ${error}`,
      }
    }
  }

  /**
   * Select dropdown option by index and option text
   */
  async selectOption(index: number, optionText: string): Promise<ActionResult> {
    try {
      this.assertIndexed()
      const element = getElementByIndex(this.selectorMap, index)
      const elemText = this.elementTextMap.get(index)
      await selectOptionElement(element as HTMLSelectElement, optionText)

      return {
        success: true,
        message: `✅ Selected option (${optionText}) in element (${elemText ?? index}).`,
      }
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to select option: ${error}`,
      }
    }
  }

  /**
   * Scroll vertically
   */
  async scroll(options: ScrollOptions): Promise<ActionResult> {
    try {
      const { down, numPages, pixels, index } = options

      this.assertIndexed()

      const scrollAmount = (pixels ?? numPages * window.innerHeight) * (down ? 1 : -1)

      const element = index !== undefined ? getElementByIndex(this.selectorMap, index) : null

      const message = await scrollVertically(scrollAmount, element)

      return {
        success: true,
        message,
      }
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to scroll: ${error}`,
      }
    }
  }

  /**
   * Scroll horizontally
   */
  async scrollHorizontally(options: ScrollHorizontallyOptions): Promise<ActionResult> {
    try {
      const { right, pixels, index } = options

      this.assertIndexed()

      const scrollAmount = pixels * (right ? 1 : -1)

      const element = index !== undefined ? getElementByIndex(this.selectorMap, index) : null

      const message = await scrollHorizontally(scrollAmount, element)

      return {
        success: true,
        message,
      }
    } catch (error) {
      return {
        success: false,
        message: `❌ Failed to scroll horizontally: ${error}`,
      }
    }
  }

  /**
   * Execute arbitrary JavaScript on the page
   */
  async executeJavascript(script: string): Promise<ActionResult> {
    try {
      // Wrap script in async function to support await
      const asyncFunction = eval(`(async () => { ${script} })`)
      const result = await asyncFunction()
      return {
        success: true,
        message: `✅ Executed JavaScript. Result: ${result}`,
      }
    } catch (error) {
      return {
        success: false,
        message: `❌ Error executing JavaScript: ${error}`,
      }
    }
  }

  // ======= Testing Support =======

  /**
   * Query element by XPath string.
   */
  async queryByXpath(xpath: string): Promise<HTMLElement | null> {
    const result = document.evaluate(
      xpath,
      document,
      null,
      XPathResult.FIRST_ORDERED_NODE_TYPE,
      null
    )
    const node = result.singleNodeValue
    return node instanceof HTMLElement ? node : null
  }

  /**
   * Get detailed info about an element by index.
   */
  async getElementDetails(index: number): Promise<ElementDetails> {
    this.assertIndexed()
    const element = getElementByIndex(this.selectorMap, index)

    const rect = element.getBoundingClientRect()
    const style = window.getComputedStyle(element)
    const isVisible =
      style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0

    const attributes: Record<string, string> = {}
    for (const attr of Array.from(element.attributes)) {
      attributes[attr.name] = attr.value
    }

    return {
      tagName: element.tagName.toLowerCase(),
      text: element.textContent?.trim() || '',
      value: (element as HTMLInputElement).value ?? undefined,
      attributes,
      visible: isVisible,
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    }
  }

  /**
   * Capture a screenshot of the current viewport as a base64 PNG.
   */

  /**
   * Find the selector index for a given DOM element.
   * Uses the internal selectorMap to reverse-lookup the element.
   * Returns -1 if the element is not found in the map.
   */
  findElementIndex(element: HTMLElement): number {
    this.assertIndexed()
    for (const [index, node] of this.selectorMap) {
      if (node.ref === element) return index
    }
    for (const [index, node] of this.selectorMap) {
      if (node.ref && node.ref.contains(element)) return index
    }
    return -1
  }

  /**
   * Simulate a hover event on an element by index.
   */
  async hoverElement(index: number): Promise<ActionResult> {
    this.assertIndexed()
    const element = getElementByIndex(this.selectorMap, index)
    await scrollIntoViewIfNeeded(element)

    const rect = element.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2

    const pointerOpts = {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      pointerType: 'mouse',
    }
    const mouseOpts = { bubbles: true, cancelable: true, clientX: x, clientY: y }

    element.dispatchEvent(new PointerEvent('pointerover', pointerOpts))
    element.dispatchEvent(new PointerEvent('pointerenter', { ...pointerOpts, bubbles: false }))
    element.dispatchEvent(new MouseEvent('mouseover', mouseOpts))
    element.dispatchEvent(new MouseEvent('mouseenter', { ...mouseOpts, bubbles: false }))

    await new Promise((r) => setTimeout(r, 100))

    element.dispatchEvent(new PointerEvent('pointerout', pointerOpts))
    element.dispatchEvent(new PointerEvent('pointerleave', { ...pointerOpts, bubbles: false }))
    element.dispatchEvent(new MouseEvent('mouseout', mouseOpts))
    element.dispatchEvent(new MouseEvent('mouseleave', { ...mouseOpts, bubbles: false }))

    return { success: true, message: `✅ Hovered element (${index})` }
  }

  /**
   * Simulate a keyboard key press on an element by index.
   */
  async pressKey(index: number, key: string): Promise<ActionResult> {
    this.assertIndexed()
    const element = getElementByIndex(this.selectorMap, index)
    element.focus({ preventScroll: true })

    const keyboardEventInit: KeyboardEventInit = {
      key,
      code: key.length === 1 ? `Key${key.toUpperCase()}` : key,
      bubbles: true,
      cancelable: true,
    }
    element.dispatchEvent(new KeyboardEvent('keydown', keyboardEventInit))
    element.dispatchEvent(new KeyboardEvent('keypress', keyboardEventInit))
    element.dispatchEvent(new KeyboardEvent('keyup', keyboardEventInit))

    return { success: true, message: `✅ Pressed ${key} on element (${index})` }
  }

  async captureScreenshot(): Promise<string> {
    // Use canvas-based viewport capture
    const canvas = document.createElement('canvas')
    const width = window.innerWidth
    const height = window.innerHeight
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!

    // Render a placeholder — full DOM screenshot requires html2canvas or similar
    // For now, capture basic viewport info as a data URL
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#666666'
    ctx.font = '14px monospace'
    ctx.fillText(`Screenshot: ${window.location.href}`, 10, 20)
    ctx.fillText(`Viewport: ${width}x${height}`, 10, 40)
    ctx.fillText(`Time: ${new Date().toISOString()}`, 10, 60)

    return canvas.toDataURL('image/png')
  }

  /**
   * Simulate a hover event on an element.
   */
  async simulateHover(element: HTMLElement): Promise<void> {
    await scrollIntoViewIfNeeded(element)

    const rect = element.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2

    const pointerOpts = {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      pointerType: 'mouse',
    }
    const mouseOpts = { bubbles: true, cancelable: true, clientX: x, clientY: y }

    element.dispatchEvent(new PointerEvent('pointerover', pointerOpts))
    element.dispatchEvent(new PointerEvent('pointerenter', { ...pointerOpts, bubbles: false }))
    element.dispatchEvent(new MouseEvent('mouseover', mouseOpts))
    element.dispatchEvent(new MouseEvent('mouseenter', { ...mouseOpts, bubbles: false }))

    await new Promise((r) => setTimeout(r, 100))

    element.dispatchEvent(new PointerEvent('pointerout', pointerOpts))
    element.dispatchEvent(new PointerEvent('pointerleave', { ...pointerOpts, bubbles: false }))
    element.dispatchEvent(new MouseEvent('mouseout', mouseOpts))
    element.dispatchEvent(new MouseEvent('mouseleave', { ...mouseOpts, bubbles: false }))
  }

  /**
   * Simulate a keyboard key press on an element.
   */
  async simulateKeyPress(element: HTMLElement, key: string): Promise<void> {
    element.focus({ preventScroll: true })

    const keyboardEventInit: KeyboardEventInit = {
      key,
      code: key.length === 1 ? `Key${key.toUpperCase()}` : key,
      bubbles: true,
      cancelable: true,
    }

    element.dispatchEvent(new KeyboardEvent('keydown', keyboardEventInit))
    element.dispatchEvent(new KeyboardEvent('keypress', keyboardEventInit))
    element.dispatchEvent(new KeyboardEvent('keyup', keyboardEventInit))

    await new Promise((r) => setTimeout(r, 50))
  }

  // ======= Mask Operations =======

  /**
   * Show the visual mask overlay.
   * Only works after mask is setup.
   */
  async showMask(): Promise<void> {
    await this.maskReady
    this.mask?.show()
  }

  /**
   * Hide the visual mask overlay.
   * Only works after mask is setup.
   */
  async hideMask(): Promise<void> {
    await this.maskReady
    this.mask?.hide()
  }

  /**
   * Dispose and clean up resources
   */
  dispose(): void {
    dom.cleanUpHighlights()
    this.flatTree = null
    this.selectorMap.clear()
    this.elementTextMap.clear()
    this.simplifiedHTML = '<EMPTY>'
    this.isIndexed = false
    this.mask?.dispose()
    this.mask = null
  }
}

export * from './actions'
export * from './browserStateBuilder'
// Export the interface contract alongside the implementation. We deliberately
// re-export only the interface symbol (not the type-* wildcard) to avoid a
// duplicate-export cycle: IPageController.ts itself re-exports ActionResult /
// BrowserState / etc. from this file.
export type { IPageController } from './IPageController'
