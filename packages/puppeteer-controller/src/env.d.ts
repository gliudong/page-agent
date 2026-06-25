/// <reference types="vite/client" />

// Ambient declarations for asset imports that unplugin-dts encounters while
// crawling the TRANSITIVE type graph of externalized @page-agent/* deps.
// Without these, dts generation emits TS2307 errors like:
//   Cannot find module './prompts/system_prompt.md?raw'   (from @page-agent/core)
//   Cannot find module './SimulatorMask.module.css'        (from @page-agent/page-controller)
// The packages owning these imports have their own env.d.ts, but those ambient
// scopes don't carry over when dts bundles types from the consumer's context.

declare module '*.md?raw' {
  const content: string
  export default content
}

declare module '*.module.css' {
  const classes: Record<string, string>
  export default classes
}
