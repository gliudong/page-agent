/**
 * ────────────────────────────────────────────────────────────────────────────
 * Verify the PUBLISHED consumption path end-to-end — NO esbuild bridge.
 *
 * This script proves that `@page-agent/puppeteer-controller` can be consumed
 * by plain Node exactly as an end user would after `npm install` from npm:
 * no bundler, no source-first workspace symlinks, no .ts anywhere.
 *
 * It simulates a publish by STAGING each internal package into a temp dir with
 * `publishConfig` promoted to top-level (mirroring scripts/pre-publish.js at
 * publish time), then a fresh throwaway project `npm install`s those staged
 * dirs as REAL dependencies, and a runner inside it imports via the bare
 * specifier `@page-agent/puppeteer-controller`.
 *
 * (We stage rather than `npm pack` because `npm pack` does NOT run the
 * `prepublishOnly` hook that promotes publishConfig — a raw pack would ship
 * the dev `main: src/*.ts` which Node can't load. Staging replicates the
 * post-publish layout without mutating the source tree.)
 *
 * If this succeeds, the publish → install → consume chain is verified.
 *
 * # Run
 *
 *   npm run build:libs    # build dist for all packages first
 *   LLM_BASE_URL=... LLM_MODEL_NAME=... [LLM_API_KEY=...] \
 *     node packages/puppeteer-controller/example/verify-published.mjs [task.yaml]
 *
 * Optional env: CHROME_PATH, HEADED, CHROME_PROFILE, CHROME_PROFILE_NO_COPY,
 *               CHROME_USER_DATA_DIR
 * ────────────────────────────────────────────────────────────────────────────
 */
import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(__dirname, '../../..')
const TASK_YAML = process.argv[2]
  ? resolve(process.cwd(), process.argv[2])
  : join(__dirname, 'search-weather.yaml')

// Internal packages to stage. The consumer (puppeteer-controller) pulls the
// others in transitively, but staging all four makes the closure explicit.
const PACKAGES = [
  'packages/llms',
  'packages/page-controller',
  'packages/core',
  'packages/puppeteer-controller',
]

function fail(msg) {
  console.error(`❌ ${msg}`)
  process.exit(1)
}

/**
 * Stage a package for installation: copy it to a temp dir with `publishConfig`
 * PROMOTED to top-level (mirroring what scripts/pre-publish.js does at publish
 * time). This is necessary because `npm pack` does NOT run `prepublishOnly`,
 * so a raw pack would ship the dev `main: src/*.ts` which Node can't load.
 *
 * We avoid running the real pre-publish.js (which mutates the source tree +
 * leaves a .bak) by doing the promotion on a throwaway copy instead.
 */
function stagePackage(srcPkgDir, stageRoot) {
  const pkgJson = JSON.parse(readFileSync(join(srcPkgDir, 'package.json'), 'utf8'))
  const name = pkgJson.name.replace(/^@[^/]+\//, '')
  const stageDir = join(stageRoot, name)
  mkdirSync(stageDir, { recursive: true })

  // Promote publishConfig → top-level, drop publishConfig + scripts that
  // would mutate the tree at install time.
  const publishConfig = pkgJson.publishConfig ?? {}
  const staged = { ...pkgJson, ...publishConfig }
  delete staged.publishConfig
  delete staged.scripts // no build hooks needed in a staged copy
  writeFileSync(join(stageDir, 'package.json'), JSON.stringify(staged, null, 2))

  // Copy only what the published `files` allowlist permits (dist/ + the
  // dom-bundle-path shim). This mirrors what `npm pack` would include.
  const allowed = pkgJson.files ?? ['dist/']
  for (const pattern of allowed) {
    // Patterns are simple paths/globs like "dist/" or "src/dom-bundle-path.js".
    const clean = pattern.replace(/\/$/, '')
    const src = join(srcPkgDir, clean)
    const dst = join(stageDir, clean)
    // Create the parent dir (cp -R of a single file won't create parents).
    mkdirSync(dirname(dst), { recursive: true })
    spawnSync('cp', ['-R', src, dst], { stdio: 'ignore' })
  }
  // LICENSE ships too (pre-publish copies it); include for fidelity.
  copyFileSync(join(REPO, 'LICENSE'), join(stageDir, 'LICENSE'))

  return stageDir
}

async function main() {
  if (!existsSync(TASK_YAML)) fail(`YAML not found: ${TASK_YAML}`)
  console.log('📄 YAML:', TASK_YAML)

  // Preflight: every package must have dist built.
  for (const p of PACKAGES) {
    if (!existsSync(join(REPO, p, 'dist'))) {
      fail(`dist not found for ${p}. Run \`npm run build:libs\` at the repo root first.`)
    }
  }

  // 1. Stage each package: temp copy with publishConfig promoted.
  const tmpRoot = mkdtempSync(join(tmpdir(), 'pa-verify-published-'))
  const stageRoot = join(tmpRoot, 'staged')
  mkdirSync(stageRoot, { recursive: true })
  console.log(`\n📦 Staging packages (publishConfig promoted) → ${stageRoot}`)
  const stagedDirs = PACKAGES.map((p) => {
    const dir = stagePackage(join(REPO, p), stageRoot)
    console.log(`   ✓ ${p}`)
    return dir
  })

  // 2. Pack staged dirs into tarballs. Critical: `npm install <local-dir>`
  //    SYMLINKS the package, breaking @page-agent/* resolution from the
  //    symlinked path. Packing to a tarball first forces npm to COPY on
  //    install, so node_modules resolution works normally.
  const tarballDir = join(tmpRoot, 'tarballs')
  mkdirSync(tarballDir, { recursive: true })
  console.log(`\n📦 Packing staged dirs into tarballs`)
  const tarballs = stagedDirs.map((dir) => {
    const r = spawnSync('npm', ['pack', '--pack-destination', tarballDir], {
      cwd: dir,
      encoding: 'utf8',
    })
    if (r.status !== 0) fail(`npm pack failed for ${dir}:\n${r.stderr}`)
    const name = r.stdout.trim().split('\n').filter(Boolean).pop()
    const tarball = join(tarballDir, name)
    console.log(`   ✓ ${name}`)
    return tarball
  })

  // 3. Throwaway consumer project.
  const projDir = join(tmpRoot, 'consumer')
  mkdirSync(projDir, { recursive: true })
  writeFileSync(
    join(projDir, 'package.json'),
    JSON.stringify({ name: 'consumer', type: 'module', private: true }, null, 2)
  )

  // 4. Install tarballs + puppeteer as REAL npm deps. Tarballs are COPIED
  //    into node_modules (not symlinked), so @page-agent/* cross-deps resolve
  //    through node_modules normally — exactly like a real `npm install`.
  console.log(`\n📥 Installing tarballs into throwaway project: ${projDir}`)
  const installArgs = ['install', '--no-save', ...tarballs, 'puppeteer@^22']
  // Always skip puppeteer's Chromium download — it 404s on mirrors and the
  // runner uses CHROME_PATH (system Chrome) or the workspace's bundled one.
  const installEnv = { ...process.env, PUPPETEER_SKIP_DOWNLOAD: 'true' }
  const installR = spawnSync('npm', installArgs, {
    cwd: projDir,
    env: installEnv,
    stdio: 'inherit',
  })
  if (installR.status !== 0) fail('npm install of tarballs failed')

  // 4. Copy the example + its task yaml into the consumer project, then run it.
  //    This makes run-yaml-task.mjs the single source of truth for "how to
  //    consume the published package" — verify-published just sets up the
  //    install environment, the example IS the runner.
  const exampleSrc = resolve(__dirname, 'run-yaml-task.mjs')
  const exampleDefaultTask = resolve(__dirname, 'search-weather.yaml')
  const runnerFile = join(projDir, 'run.mjs')
  // If a custom task was passed, copy it as task.yaml; else copy the example
  // default (search-weather.yaml) so the example's own default path resolves.
  const isDefault = TASK_YAML === exampleDefaultTask
  const taskArg = isDefault ? 'search-weather.yaml' : 'task.yaml'
  copyFileSync(isDefault ? exampleDefaultTask : TASK_YAML, join(projDir, taskArg))
  copyFileSync(exampleSrc, runnerFile)

  console.log(`\n🚀 Running the example via bare specifier (NO bundler bridge)`)
  const runR = spawnSync('node', ['run.mjs', taskArg], {
    cwd: projDir,
    env: process.env,
    stdio: 'inherit',
  })

  // 6. Cleanup.
  console.log(`\n🧹 Cleaning up ${tmpRoot}`)
  rmSync(tmpRoot, { recursive: true, force: true })

  process.exitCode = runR.status ?? 1
}

main().catch((err) => {
  console.error('verify-published crashed:', err)
  process.exitCode = 1
})
