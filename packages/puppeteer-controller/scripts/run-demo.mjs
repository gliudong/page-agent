/**
 * Example: run a YAML task file through runYamlTask().
 *
 * ────────────────────────────────────────────────────────────────────────────
 * Why this script uses an esbuild bridge (and not `import from '../dist'`):
 *
 * This monorepo is "source-first": every package's dev `main`/`exports` points
 * at `src/*.ts`, and core's source uses Vite-only `?raw` markdown imports.
 * Node 20 can neither load `.ts` nor understand `?raw`. So even the *built*
 * `dist/puppeteer-controller.js` — which externalizes `@page-agent/core` —
 * fails at runtime because Node resolves that specifier to core's `.ts` source.
 *
 * The bridge below bundles `src/index.ts` ONCE, aliasing the two `@page-agent/*`
 * workspace deps onto their prebuilt dist (where `.md?raw` is already inlined
 * and there's no `.ts` to load). The result is a self-contained ESM file the
 * demo can `import` normally. This is ~15 lines and only runs at script start.
 *
 * For PUBLISHED consumption (CI, end users), none of this is needed: a normal
 * `import { runYamlTask } from '@page-agent/puppeteer-controller'` works because
 * npm ships the built dist and the workspace symlinks are gone.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Usage:
 *   LLM_BASE_URL=... LLM_MODEL_NAME=... LLM_API_KEY=... \
 *     node packages/puppeteer-controller/scripts/run-demo.mjs [path/to/demo.yaml]
 *
 * Environment:
 *   LLM_BASE_URL          — LLM API base URL (required)
 *   LLM_MODEL_NAME        — model name (required)
 *   LLM_API_KEY           — API key (optional for local providers)
 *   CHROME_PATH           — override Chrome executable
 *   HEADED                — "1" to force a visible browser
 *   CHROME_PROFILE        — run inside an existing profile by name (e.g. "JCLocal")
 *                           or directory (e.g. "Profile 1"). COPIED to a temp dir
 *                           by default (Chrome blocks debugging on its default dir
 *                           and the copy avoids SingletonLock with a running Chrome).
 *   CHROME_PROFILE_NO_COPY — "1" to use the original profile dir (only works with a
 *                           non-default CHROME_USER_DATA_DIR + regular Chrome closed)
 *   CHROME_USER_DATA_DIR  — override Chrome user-data dir
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(__dirname, '../../..')
const DEMO_YAML = process.argv[2]
  ? resolve(process.cwd(), process.argv[2])
  : join(REPO, 'demo.yaml')
const CHROME_USER_DATA_DIR =
  process.env.CHROME_USER_DATA_DIR ||
  `${process.env.HOME}/Library/Application Support/Google/Chrome`

function requireEnv(name) {
  const v = process.env[name]
  if (!v) {
    console.error(`❌ Missing required env var: ${name}`)
    process.exit(1)
  }
  return v
}

/** Resolve a profile name (e.g. "JCLocal") to its directory via Chrome's Local State. */
function resolveProfileDir(input) {
  if (/^(Profile \d+|Default)$/i.test(input)) return input
  const statePath = join(CHROME_USER_DATA_DIR, 'Local State')
  if (!existsSync(statePath)) return input
  const cache = JSON.parse(readFileSync(statePath, 'utf8'))?.profile?.info_cache ?? {}
  for (const [dir, info] of Object.entries(cache)) {
    if (info?.name === input) return dir
  }
  console.warn(`⚠ Profile "${input}" not found in Local State; using as directory.`)
  return input
}

/** Copy a profile to a temp dir so Chrome allows remote debugging + no SingletonLock. */
function copyProfileToTmp(srcUserDataDir, profileDirectory) {
  const dest = `/tmp/pa-profile-${profileDirectory}-${process.pid}`
  rmSync(dest, { recursive: true, force: true })
  mkdirSync(dest, { recursive: true })
  const skip = new Set([
    'Cache',
    'Code Cache',
    'GPUCache',
    'Service Worker',
    'GrShaderCache',
    'GraphiteDawnCache',
    'ShaderCache',
    'blob_storage',
    'Session Storage',
    'SingletonLock',
    'SingletonCookie',
    'SingletonSocket',
    'LOCK',
  ])
  cpSync(join(srcUserDataDir, profileDirectory), join(dest, profileDirectory), {
    recursive: true,
    filter: (s) => !skip.has(s.split('/').pop()),
  })
  for (const shared of ['Local State', 'First Run']) {
    const s = join(srcUserDataDir, shared)
    if (existsSync(s)) {
      try {
        cpSync(s, join(dest, shared))
      } catch {
        /* best effort */
      }
    }
  }
  console.log(`   📋 Copied profile to ${dest}`)
  return dest
}

// ── esbuild bridge: bundle src once, aliasing @page-agent/* to prebuilt dist ──
// Necessary because this monorepo is source-first (dev `main` → src/*.ts +
// Vite-only `?raw` imports), which Node 20 can't load directly. See header.
async function loadRunYamlTask() {
  const { build } = await import('esbuild')

  // Virtual module exposing the dom-bundle path as a string default export.
  // (The real `dom-bundle-path` subpath resolves to a shim that does the same,
  //  but esbuild needs us to inline it here since we bypass normal resolution.)
  const domBundleJs = join(REPO, 'packages/page-controller/dist/injection/dom-bundle.js')

  const remapPlugin = {
    name: 'remap-workspace-deps',
    setup(b) {
      // @page-agent/core → built dist (markdown prompt already inlined)
      b.onResolve({ filter: /^@page-agent\/core$/ }, () => ({
        path: join(REPO, 'packages/core/dist/esm/page-agent-core.js'),
      }))
      // @page-agent/page-controller → built dist (DOM-free lib)
      b.onResolve({ filter: /^@page-agent\/page-controller$/ }, () => ({
        path: join(REPO, 'packages/page-controller/dist/lib/page-controller.js'),
      }))
      // @page-agent/page-controller/dom-bundle-path → virtual string export
      b.onResolve({ filter: /^@page-agent\/page-controller\/dom-bundle-path$/ }, () => ({
        path: 'virtual-bundle-path',
        namespace: 'bundle-path',
      }))
      b.onLoad({ filter: /.*/, namespace: 'bundle-path' }, () => ({
        contents: `export default ${JSON.stringify(domBundleJs)};`,
        loader: 'js',
      }))
    },
  }

  const result = await build({
    entryPoints: [resolve(__dirname, '../src/index.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    external: ['puppeteer', 'puppeteer-core', 'node:fs', 'node:os', 'node:path'],
    plugins: [remapPlugin],
    logLevel: 'silent',
    write: false,
  })
  const tmpFile = join(__dirname, '../.tmp', `runner-${process.pid}.mjs`)
  mkdirSync(dirname(tmpFile), { recursive: true })
  writeFileSync(tmpFile, result.outputFiles[0].text)
  try {
    return await import(pathToFileURL(tmpFile).href)
  } finally {
    rmSync(tmpFile, { force: true })
  }
}

async function main() {
  if (!existsSync(DEMO_YAML)) {
    console.error(`❌ YAML not found: ${DEMO_YAML}`)
    process.exit(1)
  }
  console.log('📄 YAML:', DEMO_YAML)
  console.log(`🤖 LLM: ${process.env.LLM_MODEL_NAME} @ ${process.env.LLM_BASE_URL}`)

  const { runYamlTask } = await loadRunYamlTask()

  const launch = { headless: process.env.HEADED === '1' ? false : true }
  if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH

  if (process.env.CHROME_PROFILE) {
    const dir = resolveProfileDir(process.env.CHROME_PROFILE)
    if (process.env.CHROME_PROFILE_NO_COPY === '1') {
      launch.userDataDir = CHROME_USER_DATA_DIR
      launch.profileDirectory = dir
      console.log(`👤 Profile: ${process.env.CHROME_PROFILE} → ${dir} (no copy)`)
    } else {
      launch.userDataDir = copyProfileToTmp(CHROME_USER_DATA_DIR, dir)
      launch.profileDirectory = dir
      console.log(`👤 Profile: ${process.env.CHROME_PROFILE} → ${dir} (copied)`)
    }
  }

  console.log(
    `🌐 Browser: ${launch.userDataDir ? 'headed' : launch.headless ? 'headless' : 'headed'}`
  )
  console.log('\n▶ Running...\n')

  const { report, rawHistory } = await runYamlTask({
    file: DEMO_YAML,
    llm: {
      baseURL: requireEnv('LLM_BASE_URL'),
      model: requireEnv('LLM_MODEL_NAME'),
      apiKey: process.env.LLM_API_KEY ?? '',
    },
    launch,
  })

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
  console.log(
    `\nAgent executed ${rawHistory.filter((e) => e.type === 'step').length} step event(s).`
  )
  process.exitCode = report.summary?.failed ? 1 : 0
}

main().catch((err) => {
  console.error('run-demo crashed:', err)
  process.exitCode = 1
})
