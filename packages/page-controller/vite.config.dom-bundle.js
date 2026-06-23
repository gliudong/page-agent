// @ts-check
/**
 * Separate Vite config that builds the DOM extraction logic into a single
 * self-executing IIFE bundle (`dist/injection/dom-bundle.js`).
 *
 * The bundle is injected into the target page context by PuppeteerController
 * via `page.evaluateOnNewDocument`, where it exposes `window.__pageAgent*`
 * helpers. IIFE format is required: the injected script runs without a module
 * loader, so it must self-execute and contain no `import`/`export`.
 *
 * Key differences vs. the library build (vite.config.js):
 * - entry is `src/dom-injection-entry.ts` (NOT PageController.ts) — avoids
 *   pulling in mask/actions/patches
 * - `formats: ['iife']` — single self-contained file
 * - `external: []` — fully self-contained, no peer deps at runtime
 * - `inlineDynamicImports: true` — never split, always one file
 * - no dts / no css plugin — pure JS string consumed via readFileSync
 */
import chalk from 'chalk'
import { dirname, resolve } from 'path'
import { fileURLToPath } from 'url'
import { defineConfig } from 'vite'

const __dirname = dirname(fileURLToPath(import.meta.url))

console.log(chalk.cyan(`📦 Building @page-agent/page-controller DOM injection bundle`))

export default defineConfig({
  clearScreen: false,
  publicDir: false,
  build: {
    lib: {
      entry: resolve(__dirname, 'src/dom-injection-entry.ts'),
      // IIFE global var name. Not actually referenced by consumers — they use
      // the window.__pageAgent* helpers the bundle installs. Required by Vite
      // for IIFE format.
      name: 'PageAgentDomBundle',
      fileName: 'dom-bundle',
      formats: ['iife'],
    },
    outDir: resolve(__dirname, 'dist', 'injection'),
    rollupOptions: {
      // The bundle must be fully self-contained — dom_tree logic, utils, etc.
      // are all inlined. Only `ai-motion` is used by mask (not imported here).
      external: [],
      output: {
        inlineDynamicImports: true,
        // Force the exact filename. Vite would otherwise append the format
        // suffix (e.g. `dom-bundle.iife.js`); the `./dom-bundle-path` subpath
        // export in package.json points at `dom-bundle.js`.
        entryFileNames: 'dom-bundle.js',
      },
      onwarn: function (message, handler) {
        // dom_tree/index.js legitimately uses `new Function`/eval-like patterns
        // and document access; silence EVAL warnings for this build only.
        if (message.code === 'EVAL') return
        handler(message)
      },
    },
    minify: false, // keep readable for debugging; flip to true for prod if needed
    sourcemap: false, // injected string has no source URL to map back to
    cssCodeSplit: false,
  },
  define: {
    'process.env.NODE_ENV': '"production"',
  },
})
