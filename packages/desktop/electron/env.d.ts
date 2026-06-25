/// <reference types="vite/client" />

// Ambient declarations for asset imports encountered when tsc crawls the
// transitive type graph of @page-test/* deps (?raw markdown, CSS modules).
// Same pattern as puppeteer-controller/src/env.d.ts.

declare module '*.md?raw' {
  const content: string
  export default content
}

declare module '*.module.css' {
  const classes: Record<string, string>
  export default classes
}
