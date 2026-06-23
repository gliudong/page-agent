import type { BrowserState } from './PageController'
import type { getPageInfo } from './dom/getPageInfo'

/**
 * PageInfo as produced by {@link getPageInfo}.
 *
 * Declared here (rather than imported as a value) because `getPageInfo` is a
 * function without an explicit return type annotation. This shape mirrors its
 * current return value exactly so the helper can stay DOM-free and reusable
 * from both the browser-side PageController and the Node-side PuppeteerController.
 */
export type PageInfo = ReturnType<typeof getPageInfo>

export interface BuildBrowserStateInput {
  url: string
  title: string
  pageInfo: PageInfo
  simplifiedHTML: string
  viewportExpansion: number
}

/**
 * Build a structured {@link BrowserState} from already-collected page data.
 *
 * Pure function — no DOM access. Both the browser-side `PageController` and the
 * Node-side `PuppeteerController` share this helper so the header/footer text
 * (consumed directly by the LLM) stays byte-for-byte identical across modes.
 *
 * `viewportExpansion` semantics:
 * - `-1` → full page (no viewport restriction)
 * - `0` → viewport only
 * - positive → viewport expanded by that many pixels
 *
 * Only `-1` vs. "anything else" matters for the labels below (matches the
 * original inlined logic in `PageController.getBrowserState()`).
 */
export function buildBrowserState(input: BuildBrowserStateInput): BrowserState {
  const { url, title, pageInfo: pi, simplifiedHTML: content, viewportExpansion } = input

  const fullPage = viewportExpansion === -1

  // Header: page title + url + page info line + elements label + above-scroll hint
  const titleLine = `Current Page: [${title}](${url})`

  const pageInfoLine =
    `Page info: ${pi.viewport_width}x${pi.viewport_height}px viewport, ` +
    `${pi.page_width}x${pi.page_height}px total page size, ` +
    `${pi.pages_above.toFixed(1)} pages above, ` +
    `${pi.pages_below.toFixed(1)} pages below, ` +
    `${pi.total_pages.toFixed(1)} total pages, ` +
    `at ${(pi.current_page_position * 100).toFixed(0)}% of page`

  const elementsLabel = fullPage
    ? 'Interactive elements from top layer of the current page (full page):'
    : 'Interactive elements from top layer of the current page inside the viewport:'

  const hasContentAbove = pi.pixels_above > 4
  const scrollHintAbove =
    hasContentAbove && !fullPage
      ? `... ${pi.pixels_above} pixels above (${pi.pages_above.toFixed(1)} pages) - scroll to see more ...`
      : '[Start of page]'

  const header = `${titleLine}\n${pageInfoLine}\n\n${elementsLabel}\n\n${scrollHintAbove}`

  // Footer: below-scroll hint
  const hasContentBelow = pi.pixels_below > 4
  const footer =
    hasContentBelow && !fullPage
      ? `... ${pi.pixels_below} pixels below (${pi.pages_below.toFixed(1)} pages) - scroll to see more ...`
      : '[End of page]'

  return { url, title, header, content, footer }
}
