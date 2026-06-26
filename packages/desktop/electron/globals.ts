/**
 * ESM globals shim — MUST be the first import in main.ts.
 *
 * ESM does not define __dirname / __filename (they're CommonJS globals).
 * Vite-plugin-electron bundles main.ts as ESM, but inlined CommonJS deps
 * (cosmiconfig/yargs from puppeteer) reference bare `__dirname`. Without
 * this shim they throw `ReferenceError: __dirname is not defined in ES module
 * scope` at runtime.
 *
 * This file defines the globals on globalThis BEFORE any other module code
 * runs (ESM imports are hoisted, but side-effect modules execute in import
 * order — this file has no imports, so its side effects run first).
 */
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

;(globalThis as any).__dirname = dirname(fileURLToPath(import.meta.url))
;(globalThis as any).__filename = fileURLToPath(import.meta.url)
