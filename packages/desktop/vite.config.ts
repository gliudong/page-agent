import react from '@vitejs/plugin-react'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import electron from 'vite-plugin-electron/simple'

const __dirname = dirname(fileURLToPath(import.meta.url))

// The @page-test/page-controller/dom-bundle-path subpath resolves (in source-
// first dev) to src/dom-bundle-path.js, which computes the dom-bundle.js path
// relative to ITS OWN location via import.meta.url. That breaks under bundling:
// once inlined into dist-electron/main.js, import.meta.url points at the
// bundled file, not at page-controller/src/, so the path resolves wrong.
//
// This plugin intercepts the import and replaces it with the absolute path to
// the built dom-bundle.js (at build time, not runtime), so the bundled main
// process reads the correct file regardless of where dist-electron/main.js lives.
const DOM_BUNDLE_PATH = resolve(__dirname, '../page-controller/dist/injection/dom-bundle.js')
const domBundlePathPlugin = {
  name: 'resolve-dom-bundle-path',
  enforce: 'pre' as const,
  resolveId(source: string) {
    if (source.endsWith('/dom-bundle-path')) {
      return '\0virtual-dom-bundle-path'
    }
  },
  load(id: string) {
    if (id === '\0virtual-dom-bundle-path') {
      return `export default ${JSON.stringify(DOM_BUNDLE_PATH)}`
    }
  },
}

// Vite config for the Electron desktop app.
//
// `vite-plugin-electron/simple` provides the full dev experience in one `vite` command:
// - Renderer: native Vite HMR + React fast refresh (via @vitejs/plugin-react)
// - Main/preload: auto-rebuild + Electron auto-restart on electron/*.ts changes
// - Dev server URL is injected into process.env.VITE_DEV_SERVER_URL so
//   electron/main.ts can loadURL() it.
//
// In production build mode, the plugin outputs all three targets:
// - Renderer → dist/renderer/ (this vite config's build.outDir)
// - Main → dist-electron/main.js
// - Preload → dist-electron/preload.cjs
export default defineConfig({
  plugins: [
    react(),
    electron({
      main: {
        // Shortcut of build.lib.entry
        entry: 'electron/main.ts',
        vite: {
          plugins: [domBundlePathPlugin],
          build: {
            rolldownOptions: {
              // Runtime deps stay external — they resolve from node_modules
              // at runtime, not inlined into the main bundle.
              external: ['electron', 'electron-store', 'puppeteer-core'],
            },
          },
        },
      },
      preload: {
        // Shortcut of build.rolldownOptions.input on Vite 8
        input: 'electron/preload.ts',
        vite: {
          build: {
            // Preload scripts use `require('electron')` — build as CJS (.cjs)
            // so Node's ESM loader doesn't reject `require`.
            // The output file is `preload.cjs` (not `.mjs`).
            rollupOptions: {
              external: ['electron'],
              output: {
                entryFileNames: 'preload.cjs',
                format: 'cjs',
              },
            },
          },
        },
      },
    }),
  ],
  base: './',
  root: '.',
  build: {
    outDir: 'dist/renderer',
    emptyOutDir: true,
  },
  server: {
    port: 5174,
  },
})
