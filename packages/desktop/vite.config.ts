import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Vite config for the Electron renderer (React UI).
// The main process is compiled separately via `tsc -p electron/tsconfig.json`.
// `base: './'` ensures the built index.html uses relative asset paths so
// Electron can load it via loadFile.
export default defineConfig({
  plugins: [react()],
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
