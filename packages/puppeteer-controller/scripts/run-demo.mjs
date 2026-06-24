/**
 * Example: run the repo-root demo.yaml through runYamlTask() in Node.
 *
 * Usage:
 *   LLM_BASE_URL=... LLM_MODEL_NAME=... LLM_API_KEY=... \
 *     node packages/puppeteer-controller/scripts/run-demo.mjs [path/to/demo.yaml]
 *
 * Environment:
 *   LLM_BASE_URL   — LLM API base URL (required)
 *   LLM_MODEL_NAME — model name (required)
 *   LLM_API_KEY    — API key (optional for local providers)
 *   CHROME_PATH    — override Chrome executable (optional; falls back to puppeteer's bundled one)
 *   HEADED         — set to "1" to run with a visible browser
 *
 * The script bundles the TS source with esbuild on the fly (Node 20 has no
 * native TS loader), then calls the real runYamlTask() — same approach as the
 * controller smoke test.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(__dirname, '../../..')
const DEMO_YAML = process.argv[2]
  ? resolve(process.cwd(), process.argv[2])
  : join(REPO, 'demo2.yaml')

function requireEnv(name) {
  const v = process.env[name]
  if (!v) {
    console.error(`❌ Missing required env var: ${name}`)
    process.exit(1)
  }
  return v
}

async function main() {
  if (!existsSync(DEMO_YAML)) {
    console.error(`❌ YAML file not found: ${DEMO_YAML}`)
    process.exit(1)
  }
  console.log('📄 YAML:', DEMO_YAML)

  // const baseURL = requireEnv('LLM_BASE_URL')
  // const model = requireEnv('LLM_MODEL_NAME')
  const baseURL = 'https://api.deepseek.com'
  const model = 'deepseek-v4-flash'
  // const apiKey = process.env.LLM_API_KEY ?? ''
  const apiKey = 'sk-46885bdf96704198aed3fb7705d2877c'
  console.log(`🤖 LLM: ${model} @ ${baseURL}`)

  // Bundle the real TS source with esbuild, remapping internal deps onto
  // workspace source so the bundle stays Node-runnable without mask/CSS.
  const { build } = await import('esbuild')
  const pageControllerDir = join(REPO, 'packages/page-controller/src')
  const coreDir = join(REPO, 'packages/core/src')

  // Virtual module that exposes the DOM-free subset of @page-agent/page-controller
  // used by the runner. Importing the full PageController.ts would pull in
  // mask/CSS/SVG/markdown — none of which belong in a Node bundle. esbuild
  // erases `import type`, so the type names below add zero runtime weight.
  const PC_VIRTUAL = `
    export { buildBrowserState } from ${JSON.stringify(join(pageControllerDir, 'browserStateBuilder.ts'))}
    export type {
      ActionResult, BrowserState, ElementDetails,
      IPageController, ScrollHorizontallyOptions, ScrollOptions,
    } from ${JSON.stringify(join(pageControllerDir, 'PageController.ts'))}
  `

  const remapPlugin = {
    name: 'remap-internal-deps',
    setup(b) {
      // `.md?raw` imports (system prompt) → load the markdown file as a string.
      // The core agent imports its system prompt this way; in a Node bundle we
      // just inline the file text.
      b.onLoad({ filter: /\.md$/ }, async (args) => ({
        contents: readFileSync(args.path, 'utf8'),
        loader: 'text',
      }))

      // @page-agent/page-controller → virtual DOM-free subset (see PC_VIRTUAL).
      b.onResolve({ filter: /^@page-agent\/page-controller$/ }, () => ({
        path: 'virtual-pc',
        namespace: 'pc',
      }))
      b.onLoad({ filter: /.*/, namespace: 'pc' }, () => ({
        contents: PC_VIRTUAL,
        // Must be 'ts' (not 'js') so `export type` is understood.
        loader: 'ts',
        resolveDir: REPO,
      }))
      b.onResolve({ filter: /^@page-agent\/page-controller\/dom-bundle-path$/ }, () => ({
        path: 'virtual-bundle-path',
        namespace: 'bundle-path',
      }))
      b.onLoad({ filter: /.*/, namespace: 'bundle-path' }, () => {
        const bundlePath = join(REPO, 'packages/page-controller/dist/injection/dom-bundle.js')
        return { contents: `export default ${JSON.stringify(bundlePath)};`, loader: 'js' }
      })
      // @page-agent/core → source entry. This pulls in PageAgentCore + tools +
      // the testing DSL (parser/prompt/reporter), all DOM-free.
      b.onResolve({ filter: /^@page-agent\/core$/ }, () => ({
        path: join(coreDir, 'PageAgentCore.ts'),
      }))
      // @page-agent/llms → source entry
      b.onResolve({ filter: /^@page-agent\/llms$/ }, () => ({
        path: join(REPO, 'packages/llms/src/index.ts'),
      }))
    },
  }

  const result = await build({
    entryPoints: [resolve(__dirname, '../src/index.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    external: ['puppeteer', 'puppeteer-core'],
    plugins: [remapPlugin],
    logLevel: 'warning',
    write: false,
  })

  // Write the bundle INSIDE the package dir (not the OS tempdir) so Node's
  // ESM resolution can walk up to the repo's node_modules and find `puppeteer`.
  // A /tmp path would fail with ERR_MODULE_NOT_FOUND for `puppeteer`.
  const tmpDir = join(__dirname, '../.tmp')
  mkdirSync(tmpDir, { recursive: true })
  const tmpFile = join(tmpDir, `runner-${process.pid}.mjs`)
  writeFileSync(tmpFile, result.outputFiles[0].text)

  let runYamlTask
  try {
    ;({ runYamlTask } = await import(pathToFileURL(tmpFile).href))
  } finally {
    // The imported module is cached; safe to delete the temp file.
    rmSync(tmpFile, { force: true })
  }

  const headed = process.env.HEADED === '1'
  const launch = { headless: false }
  if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH

  console.log(`🌐 Browser: ${headed ? 'headed' : 'headless'}`)
  console.log('\n▶ Running demo.yaml...\n')

  const { report, rawHistory } = await runYamlTask({
    file: DEMO_YAML,
    llm: { baseURL, model, apiKey },
    launch,
  })

  // Print a concise human-readable summary.
  console.log('\n========== Test Report ==========')
  if (report.summary) {
    console.log(
      `Total: ${report.summary.total}  Passed: ${report.summary.passed}  Failed: ${report.summary.failed}`
    )
  }
  for (const task of report.tasks ?? []) {
    console.log(`\n## ${task.name}`)
    for (const step of task.steps ?? []) {
      const icon = step.status === 'passed' ? '✓' : step.status === 'failed' ? '✗' : '·'
      console.log(`  ${icon} [${step.type ?? '?'}] ${step.instruction ?? ''}`)
      if (step.error) console.log(`      ${step.error}`)
    }
  }

  // Surface step count for quick health check.
  const stepCount = rawHistory.filter((e) => e.type === 'step').length
  console.log(`\nAgent executed ${stepCount} step event(s).`)
  process.exitCode = report.summary?.failed ? 1 : 0
}

main().catch((err) => {
  console.error('run-demo crashed:', err)
  process.exitCode = 1
})
