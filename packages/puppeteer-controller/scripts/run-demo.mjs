/**
 * Example: run the repo-root demo.yaml through runYamlTask() in Node.
 *
 * Usage:
 *   LLM_BASE_URL=... LLM_MODEL_NAME=... LLM_API_KEY=... \
 *     node packages/puppeteer-controller/scripts/run-demo.mjs [path/to/demo.yaml]
 *
 * Environment:
 *   LLM_BASE_URL       — LLM API base URL (required)
 *   LLM_MODEL_NAME     — model name (required)
 *   LLM_API_KEY        — API key (optional for local providers)
 *   CHROME_PATH        — override Chrome executable (optional; falls back to bundled)
 *   HEADED             — set to "1" to run with a visible browser
 *   CHROME_PROFILE     — run inside an existing Chrome profile, by name (e.g.
 *                        "JCLocal") or directory (e.g. "Profile 1"). Reuses the
 *                        profile's cookies/sessions. The profile is COPIED to
 *                        a temp dir by default (Chrome blocks remote debugging
 *                        on its default user-data dir, and the copy avoids
 *                        SingletonLock conflicts with a running Chrome).
 *   CHROME_PROFILE_NO_COPY — set to "1" with CHROME_PROFILE to use the original
 *                        profile dir directly (no copy). Only works if
 *                        CHROME_USER_DATA_DIR is a NON-default location and the
 *                        regular Chrome using it is closed.
 *   CHROME_USER_DATA_DIR — override the Chrome user-data dir (default:
 *                        ~/Library/Application Support/Google/Chrome on macOS)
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

// Default Chrome user-data directory on macOS. Override via CHROME_USER_DATA_DIR.
const CHROME_USER_DATA_DIR =
  process.env.CHROME_USER_DATA_DIR ||
  `${process.env.HOME}/Library/Application Support/Google/Chrome`

/**
 * Resolve a profile name (e.g. "JCLocal") or directory (e.g. "Profile 1",
 * "Default") to its directory name under CHROME_USER_DATA_DIR.
 *
 * Reads Chrome's "Local State" info_cache, which maps "Profile N" → human
 * name. If the input already looks like a profile dir, it's returned as-is.
 *
 * Returns the resolved directory name (caller pairs it with userDataDir).
 */
async function resolveProfileByName(input) {
  // Looks like a directory already ("Profile 1", "Default") → use directly.
  if (/^(Profile \d+|Default)$/i.test(input)) {
    return { resolveProfileDir: input }
  }
  const statePath = join(CHROME_USER_DATA_DIR, 'Local State')
  if (!existsSync(statePath)) {
    console.warn(`⚠ Could not find Chrome "Local State" at ${statePath}; using "${input}" as-is.`)
    return { resolveProfileDir: input }
  }
  const cache = JSON.parse(readFileSync(statePath, 'utf8'))
  const infoCache = cache?.profile?.info_cache ?? {}
  for (const [dir, info] of Object.entries(infoCache)) {
    if (info?.name === input) return { resolveProfileDir: dir }
  }
  console.warn(`⚠ Profile name "${input}" not found in Local State; using it as a directory name.`)
  return { resolveProfileDir: input }
}

/**
 * Copy a Chrome profile into a temp user-data dir so the agent can run against
 * a logged-in profile WITHOUT closing the regular Chrome (which locks the
 * original profile via SingletonLock).
 *
 * Strategy: create a fresh user-data dir skeleton, then `cp -R` the specific
 * profile dir + the "Default" shared assets (Local State, First Run, etc.).
 * We intentionally skip large/unnecessary caches (Code Cache, GPUCache,
 * Service Worker) to keep the copy fast.
 *
 * Returns the temp userDataDir + profileDirectory to pass to puppeteer.
 */
async function copyProfileToTmp(srcUserDataDir, profileDirectory) {
  const { cpSync, mkdirSync, rmSync, existsSync: exists } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const dest = join(tmpdir(), `pa-profile-${profileDirectory}-${process.pid}`)
  rmSync(dest, { recursive: true, force: true })
  mkdirSync(dest, { recursive: true })

  const srcProfile = join(srcUserDataDir, profileDirectory)
  if (!exists(srcProfile)) {
    throw new Error(`Profile source not found: ${srcProfile}`)
  }

  // Skip lists — caches/locks that bloat the copy or break under copy.
  const skip = new Set([
    'Cache',
    'Code Cache',
    'GPUCache',
    'Service Worker',
    'GrShaderCache',
    'GraphiteDawnCache',
    'ShaderCache',
    'blob_storage',
    'Session Storage', // copy would resurrect stale sessions; let agent re-auth
    'SingletonLock',
    'SingletonCookie',
    'SingletonSocket',
    'LOCK',
  ])
  const filter = (s) => {
    const base = s.split('/').pop()
    return !skip.has(base)
  }

  // Copy the chosen profile dir.
  cpSync(srcProfile, join(dest, profileDirectory), { recursive: true, filter })
  // Copy top-level shared files Chrome needs to recognize the user-data dir.
  for (const shared of ['Local State', 'First Run']) {
    const s = join(srcUserDataDir, shared)
    if (exists(s)) {
      try {
        cpSync(s, join(dest, shared))
      } catch {
        /* best effort */
      }
    }
  }

  console.log(`   📋 Copied profile to ${dest}`)
  return { userDataDir: dest, profileDirectory }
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

  // Optional: run inside an existing Chrome profile by name (e.g. "JCLocal")
  // or directory (e.g. "Profile 1" / "Default"). Resolves the name → dir
  // via Chrome's "Local State" so callers don't need to know "Profile N".
  //
  // Implementation note: we ALWAYS copy the profile into a temp user-data dir
  // (the default Chrome user-data dir refuses remote debugging — Chrome prints
  // "DevTools remote debugging requires a non-default data directory" and
  // puppeteer times out after 30s waiting for the WS endpoint). Copying also
  // sidesteps the SingletonLock conflict with a running regular Chrome.
  //
  // Set CHROME_PROFILE_NO_COPY=1 to skip the copy and use the original dir
  // directly — only works if you point CHROME_USER_DATA_DIR at a NON-default
  // location AND the regular Chrome using it is closed.
  const profile = process.env.CHROME_PROFILE
  if (profile) {
    const { resolveProfileDir } = await resolveProfileByName(profile)
    if (process.env.CHROME_PROFILE_NO_COPY === '1') {
      launch.userDataDir = CHROME_USER_DATA_DIR
      launch.profileDirectory = resolveProfileDir
      console.log(`👤 Chrome profile: ${profile} → ${resolveProfileDir} (no copy)`)
      console.log(`   ⚠️ Requires non-default CHROME_USER_DATA_DIR + regular Chrome closed`)
    } else {
      const copied = await copyProfileToTmp(CHROME_USER_DATA_DIR, resolveProfileDir)
      launch.userDataDir = copied.userDataDir
      launch.profileDirectory = copied.profileDirectory
      console.log(`👤 Chrome profile: ${profile} → copy at ${copied.userDataDir}`)
    }
  }

  const effectiveHeaded = launch.userDataDir ? true : headed
  console.log(`🌐 Browser: ${effectiveHeaded ? 'headed' : 'headless'}`)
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
