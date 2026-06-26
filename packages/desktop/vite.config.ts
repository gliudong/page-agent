import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import electron from 'vite-plugin-electron/simple'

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
// - Preload → dist-electron/preload.js
export default defineConfig({
  plugins: [
    react(),
    electron({
      main: {
        // Shortcut of build.lib.entry
        entry: 'electron/main.ts',
        vite: {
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
