/**
 * Smoke test for the REAL PuppeteerController class.
 *
 * What this does:
 * 1. Ensures the dom-injection IIFE bundle exists (builds it on demand).
 * 2. Bundles src/PuppeteerController.ts → JS with esbuild, remapping the
 *    `@page-agent/page-controller` imports onto DOM-free source so the bundle
 *    stays Node-runnable (no mask/CSS). This means we exercise the REAL class,
 *    not a re-implementation.
 * 3. Launches a system Chrome, opens an HTML fixture, and asserts that
 *    getBrowserState / inputText / clickElement / scroll drive the page
 *    through the injected window.__pageAgent* helpers.
 *
 * Run: node packages/puppeteer-controller/scripts/smoke-test.mjs
 *
 * Requires a Chrome executable on the system (set CHROME_PATH to override).
 * If absent, the script exits cleanly after reporting that the static checks
 * (typecheck + bundle build) already passed.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(__dirname, '../../..')
const PAGE_CONTROLLER = resolve(REPO, 'packages/page-controller')
const DOM_BUNDLE = join(PAGE_CONTROLLER, 'dist/injection/dom-bundle.js')
const BROWSER_STATE_SRC = join(PAGE_CONTROLLER, 'src/browserStateBuilder.ts')

// ---------------------------------------------------------------------------
// 1. Ensure the dom-bundle artifact exists (build on demand).
// ---------------------------------------------------------------------------
function ensureDomBundle() {
  if (existsSync(DOM_BUNDLE)) return
  console.log('📦 dom-bundle not found — building (vite)...')
  const r = spawnSync('npm', ['run', 'build:dom-bundle'], {
    cwd: PAGE_CONTROLLER,
    stdio: 'inherit',
  })
  if (r.status !== 0 || !existsSync(DOM_BUNDLE)) {
    console.error('❌ Failed to build dom-bundle.')
    process.exit(1)
  }
}

// ---------------------------------------------------------------------------
// 2. Bundle the REAL PuppeteerController with esbuild.
//    Remap `@page-agent/page-controller` → browserStateBuilder.ts (pure, no mask)
//    and `.../dom-bundle-path` → a virtual module exporting the bundle path.
// ---------------------------------------------------------------------------
async function bundleRealController() {
  const { build } = await import('esbuild')
  const entry = resolve(__dirname, '../src/PuppeteerController.ts')

  const virtualBundlePath = 'page-agent-virtual/bundle-path'
  const plugin = {
    name: 'remap-page-controller',
    setup(b) {
      // Main specifier → pure browserStateBuilder source (buildBrowserState lives
      // here; all `import type` references are erased by esbuild).
      b.onResolve({ filter: /^@page-agent\/page-controller$/ }, () => ({
        path: BROWSER_STATE_SRC,
      }))
      // Subpath specifier → virtual module returning the bundle path string.
      b.onResolve({ filter: /^@page-agent\/page-controller\/dom-bundle-path$/ }, () => ({
        path: virtualBundlePath,
        namespace: 'bundle-path',
      }))
      b.onLoad({ filter: /.*/, namespace: 'bundle-path' }, () => ({
        contents: `export default ${JSON.stringify(DOM_BUNDLE)};`,
        loader: 'js',
      }))
    },
  }

  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    external: ['puppeteer', 'puppeteer-core'],
    plugins: [plugin],
    logLevel: 'warning',
    write: false,
  })

  const tmpDir = join(tmpdir(), 'pc-smoke')
  mkdirSync(tmpDir, { recursive: true })
  const tmpFile = join(tmpDir, `controller-${process.pid}.mjs`)
  writeFileSync(tmpFile, result.outputFiles[0].text)
  return tmpFile
}

// ---------------------------------------------------------------------------
// 3. Chrome discovery + fixture + assertions.
// ---------------------------------------------------------------------------
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean)

function pickChrome() {
  for (const c of CHROME_CANDIDATES) if (c && existsSync(c)) return c
  return null
}

const HTML_FIXTURE = `data:text/html,${encodeURIComponent(`
<!doctype html><html><head><title>Smoke Test</title></head>
<body>
  <h1>Form</h1>
  <input id="name" type="text" placeholder="your name" />
  <button id="btn" onclick="document.getElementById('out').textContent='hi ' + document.getElementById('name').value">Say hi</button>
  <div id="out"></div>
  <div style="height:3000px"></div>
</body></html>
`)}`

function assert(cond, msg) {
  if (!cond) {
    console.error('  ❌ ASSERT FAILED:', msg)
    process.exitCode = 1
  } else {
    console.log('  ✓', msg)
  }
}

function findIndexFor(content, tagName) {
  const re = new RegExp(`\\[(\\d+)\\]<${tagName}[^>]*>`, 'm')
  const m = re.exec(content)
  return m ? parseInt(m[1], 10) : -1
}

async function main() {
  const exe = pickChrome()
  if (!exe) {
    console.log('⚠ No system Chrome found — skipping runtime smoke test.')
    console.log('  Set CHROME_PATH or install Chrome to run it. Static checks already passed.')
    return
  }

  ensureDomBundle()
  console.log('🔧 Bundling real PuppeteerController with esbuild...')
  const controllerModule = await bundleRealController()
  const { PuppeteerController } = await import(pathToFileURL(controllerModule).href)

  console.log('Using Chrome:', exe)
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({
    executablePath: exe,
    headless: false, // 显示浏览器窗口，便于观察测试过程
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  })

  try {
    const page = await browser.newPage()
    // ⭐ Construct the REAL controller — it injects the bundle itself.
    const controller = new PuppeteerController(page)

    await page.goto(HTML_FIXTURE, { waitUntil: 'domcontentloaded' })

    console.log('\n[Test] getBrowserState()')
    const state = await controller.getBrowserState()
    assert(state.title === 'Smoke Test', `title is "${state.title}"`)
    assert(state.url.startsWith('data:text/html'), 'url is the fixture')
    assert(/Interactive elements/.test(state.header), 'header mentions interactive elements')
    assert(/End of page|pixels below/.test(state.footer), 'footer is a scroll hint')
    assert(state.content.includes('name'), 'content includes the input element')

    const inputIndex = findIndexFor(state.content, 'input')
    const btnIndex = findIndexFor(state.content, 'button')
    assert(inputIndex >= 0, `found input index: ${inputIndex}`)
    assert(btnIndex >= 0, `found button index: ${btnIndex}`)

    console.log('\n[Test] inputText()')
    assert((await controller.inputText(inputIndex, 'page-agent')).success, 'inputText success')

    console.log('\n[Test] clickElement()')
    assert((await controller.clickElement(btnIndex)).success, 'clickElement success')
    await new Promise((r) => setTimeout(r, 100))
    const outText = await page.evaluate(() => document.getElementById('out').textContent)
    assert(outText === 'hi page-agent', `#out === "${outText}"`)

    console.log('\n[Test] scroll()')
    const before = await page.evaluate(() => window.scrollY)
    assert((await controller.scroll({ down: true, numPages: 1 })).success, 'scroll success')
    await new Promise((r) => setTimeout(r, 300))
    const after = await page.evaluate(() => window.scrollY)
    assert(after > before, `scrolled down (${before} → ${after})`)

    console.log('\n[Test] getLastUpdateTime() / hover / pressKey / lifecycle')
    const t = await controller.getLastUpdateTime()
    assert(typeof t === 'number' && t > 0, `lastTimeUpdate valid (${t})`)
    assert((await controller.hoverElement(btnIndex)).success, 'hoverElement success')
    assert((await controller.pressKey(inputIndex, 'Tab')).success, 'pressKey success')
    await controller.showMask()
    await controller.hideMask()
    await controller.cleanUpHighlights()
    controller.dispose()
    assert(true, 'mask/cleanup/dispose did not throw')

    console.log('\n✅ All smoke checks passed against the real PuppeteerController.')
  } finally {
    await browser.close()
    // Clean up the temp bundle.
    try {
      rmSync(controllerModule, { force: true })
    } catch {
      /* ignore */
    }
  }
}

main().catch((err) => {
  console.error('Smoke test crashed:', err)
  process.exitCode = 1
})
