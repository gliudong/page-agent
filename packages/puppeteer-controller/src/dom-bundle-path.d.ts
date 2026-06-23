/**
 * Ambient module declaration for the `@page-agent/page-controller/dom-bundle-path`
 * subpath. It resolves at runtime to a string file path (the built IIFE bundle),
 * but has no associated `.d.ts`, so without this declaration TypeScript fails
 * to resolve the import.
 *
 * The actual default export is a resolved filesystem path to
 * `dist/injection/dom-bundle.js` inside @page-agent/page-controller.
 */
declare module '@page-agent/page-controller/dom-bundle-path' {
  const path: string
  export default path
}
