import type {
  ActionResult,
  BrowserState,
  ElementDetails,
  ScrollHorizontallyOptions,
  ScrollOptions,
} from './PageController'

/**
 * Abstract interface for PageController.
 *
 * Design principles:
 * - Does NOT extend EventTarget. Node/Puppeteer mode has no UI and never dispatches
 *   DOM events. The browser-side `PageController` still keeps `extends EventTarget`,
 *   but that is an implementation detail, not part of this contract.
 * - Declares only the methods that `PageAgentCore` + `core/src/tools` actually call
 *   (see the "core 依赖的 14 个方法清单" in docs/puppeteer-hybrid-architecture.md).
 * - Other methods (queryByXpath / getElementDetails / captureScreenshot /
 *   findElementIndex / updateTree) are NOT on the core call path, so they are
 *   declared optional — implementations may provide them for testing/inspection.
 */
export interface IPageController {
  // ===== Required (called by PageAgentCore + tools) =====

  // State queries
  getLastUpdateTime(): Promise<number>
  getBrowserState(): Promise<BrowserState>

  // Element operations (one per core/src/tools/index.ts tool)
  clickElement(index: number): Promise<ActionResult>
  inputText(index: number, text: string): Promise<ActionResult>
  selectOption(index: number, optionText: string): Promise<ActionResult>
  scroll(options: ScrollOptions): Promise<ActionResult>
  scrollHorizontally(options: ScrollHorizontallyOptions): Promise<ActionResult>
  executeJavascript(script: string): Promise<ActionResult>
  hoverElement(index: number): Promise<ActionResult>
  pressKey(index: number, key: string): Promise<ActionResult>

  // Mask / cleanup / lifecycle
  showMask(): Promise<void>
  hideMask(): Promise<void>
  cleanUpHighlights(): Promise<void>
  dispose(): void

  // ===== Optional (browser-side needs them, Node-side may stub) =====

  // DOM tree refresh: browser-side calls it internally inside getBrowserState(),
  // Puppeteer-side does the same via page.evaluate, so it stays out of the contract.
  updateTree?(): Promise<string>

  // Test/inspection helpers. Node-side has no HTMLElement reference to return
  // across the process boundary (see PuppeteerController.queryByXpath → null).
  queryByXpath?(xpath: string): Promise<HTMLElement | null>
  getElementDetails?(index: number): Promise<ElementDetails>
  captureScreenshot?(): Promise<string>
}

// Re-export shared types so consumers can import everything from this package
// via a single entry point.
export type { ActionResult, BrowserState, ElementDetails, ScrollHorizontallyOptions, ScrollOptions }
