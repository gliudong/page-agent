// Resolved path to the DOM injection IIFE bundle.
//
// This shim exists so that `import domBundlePath from
// '@page-agent/page-controller/dom-bundle-path'` returns the bundle's file
// path as a STRING — it must NOT execute the bundle (the IIFE touches `window`
// and crashes under Node). The subpath export in package.json points here.
//
// Dev mode resolves to the built artifact under dist/injection/. If the bundle
// hasn't been built yet, this throws a clear actionable error rather than a
// cryptic ENOENT at readFileSync time.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const bundlePath = join(here, '..', 'dist', 'injection', 'dom-bundle.js')

export default bundlePath
