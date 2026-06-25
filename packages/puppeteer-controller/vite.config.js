// @ts-check
import chalk from 'chalk'
import { dirname, resolve } from 'path'
import dts from 'unplugin-dts/vite'
import { fileURLToPath } from 'url'
import { defineConfig } from 'vite'

const __dirname = dirname(fileURLToPath(import.meta.url))

console.log(chalk.cyan(`📦 Building @page-agent/puppeteer-controller`))

export default defineConfig({
  clearScreen: false,
  plugins: [
    dts({
      bundleTypes: true,
      compilerOptions: {
        composite: true,
        noEmit: false,
        emitDeclarationOnly: true,
        declaration: true,
      },
    }),
  ],
  publicDir: false,
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'PuppeteerController',
      fileName: 'puppeteer-controller',
      formats: ['es'],
    },
    // Flat outDir matches publishConfig.exports.".".default → ./dist/puppeteer-controller.js
    outDir: resolve(__dirname, 'dist'),
    rollupOptions: {
      // Externalize everything that should resolve from the consumer's
      // node_modules at runtime: puppeteer, Node built-ins, and all
      // @page-agent/* workspace deps (core, page-controller). The
      // `dom-bundle-path` subpath is covered by the @page-agent/ regex.
      external: ['puppeteer', 'node:fs', 'node:os', 'node:path', /^@page-agent\//],
    },
    minify: false,
    sourcemap: true,
  },
  define: {
    'process.env.NODE_ENV': '"production"',
  },
})
