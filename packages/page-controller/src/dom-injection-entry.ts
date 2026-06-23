/**
 * IIFE bundle entry — gets built into a single self-executing file
 * (`dist/injection/dom-bundle.js`) and injected into the target page context
 * by PuppeteerController via `page.evaluateOnNewDocument`.
 *
 * ⚠️ Constraints for this entry:
 * - Only import DOM extraction *functions* — never import `PageController` class,
 *   `SimulatorMask`, `actions.ts`, `patches/*`, etc. They pull in browser-only
 *   concerns (mask DOM, React patching, pointer simulation) that have no place
 *   in a headless injection bundle and would balloon its size.
 * - Do NOT call `initNavigationListeners()`. That registers popstate/hashchange
 *   listeners + a `setInterval` that would leak across page contexts. The
 *   Puppeteer driver refreshes state on demand instead.
 * - All state (`__selectorMap`, `__currentSimplifiedHTML`) is module-scoped, so
 *   it lives inside the page context where `HTMLElement` references are valid.
 *   Crossing the `page.evaluate` boundary only ever returns plain JSON / strings.
 */
import type { FlatDomTree, InteractiveElementDomNode } from './dom/dom_tree/type'
import { getPageInfo } from './dom/getPageInfo'
import { flatTreeToString, getFlatTree, getSelectorMap } from './dom/index'

// Module-scoped state — valid only inside the page context.
const __selectorMap = new Map<number, HTMLElement>()
let __currentSimplifiedHTML = '<EMPTY>'

/**
 * ⭐ Primary entry: refresh the DOM tree and rebuild the index → element map.
 *
 * Returns the simplified HTML so callers can avoid an extra round-trip.
 * Analogous to PageController.updateTree(), but executes in-page.
 */
;(window as any).__pageAgentUpdateTree = function (config?: any): string {
  const flatTree: FlatDomTree = getFlatTree(config || {})
  const simplifiedHTML = flatTreeToString(
    flatTree,
    config?.includeAttributes,
    config?.keepSemanticTags
  )

  // Rebuild index → element map inside the page context (refs are valid here).
  __selectorMap.clear()
  const selectorMap = getSelectorMap(flatTree) as Map<number, InteractiveElementDomNode>
  for (const [index, node] of selectorMap) {
    __selectorMap.set(index, node.ref)
  }
  __currentSimplifiedHTML = simplifiedHTML
  return simplifiedHTML
}

/** Element reference getter — used inside page.evaluate by click/input/etc. */
;(window as any).__pageAgentGetElementByIndex = function (index: number): HTMLElement | null {
  return __selectorMap.get(index) ?? null
}

/** Read the last simplified HTML without re-extracting. */
;(window as any).__pageAgentGetSimplifiedHTML = function (): string {
  return __currentSimplifiedHTML
}

/** Page info getter — reads window.innerWidth etc. in-page. */
;(window as any).__pageAgentGetPageInfo = function () {
  return getPageInfo()
}
