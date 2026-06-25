/**
 * Out-of-the-box example: run a YAML task with @page-agent/puppeteer-controller.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * # What this is
 *
 * The minimal, copy-pasteable template for using runYamlTask(). This is the
 * code you'd put in your own project after `npm install @page-agent/puppeteer-controller`.
 * It shows the entire public API surface in ~15 lines.
 *
 * # How to run it in THIS repo
 *
 * This monorepo is "source-first": the bare specifier '@page-agent/puppeteer-controller'
 * resolves to src/*.ts during dev, which Node can't load. So to RUN this example
 * locally, use verify-published.mjs — it stages the packages as if published,
 * installs them into a throwaway project, and runs a copy of this example there:
 *
 *   npm run build:libs
 *   LLM_BASE_URL=... LLM_MODEL_NAME=... \
 *     node packages/puppeteer-controller/example/verify-published.mjs [task.yaml]
 *
 * Or, in your own project after `npm install @page-agent/puppeteer-controller`:
 *
 *   LLM_BASE_URL=... LLM_MODEL_NAME=... node run-yaml-task.mjs [task.yaml]
 *
 * # Prerequisites
 *
 *   - Node.js >= 20
 *   - An LLM endpoint (OpenAI-compatible). Cheapest free option: run Ollama
 *     locally (`ollama run qwen3:14b`) and set LLM_BASE_URL=http://localhost:11434/v1
 *   - A Chrome/Chromium binary. Either let puppeteer download its bundled one
 *     or set CHROME_PATH to a system Chrome.
 *
 * # Environment
 *
 *   LLM_BASE_URL    — required. LLM API base URL (OpenAI-compatible).
 *   LLM_MODEL_NAME  — required. Model name.
 *   LLM_API_KEY     — optional. API key (omit for local providers like Ollama).
 *   CHROME_PATH     — optional. System Chrome executable path.
 *   HEADED          — optional. "1" to show the browser window (default: headless).
 * ────────────────────────────────────────────────────────────────────────────
 */
import { runYamlTask } from '@page-agent/puppeteer-controller'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DEFAULT_TASK = join(__dirname, 'search-weather.yaml')
const taskPath = process.argv[2] ? resolve(process.cwd(), process.argv[2]) : DEFAULT_TASK

function fail(msg) {
  console.error(`❌ ${msg}`)
  process.exit(1)
}

async function main() {
  if (!existsSync(taskPath)) fail(`Task YAML not found: ${taskPath}`)

  // const baseURL = process.env.LLM_BASE_URL
  // const model = process.env.LLM_MODEL_NAME

  const baseURL = 'https://api.deepseek.com'
  const model = 'deepseek-v4-flash'
  if (!baseURL || !model) fail('LLM_BASE_URL and LLM_MODEL_NAME env vars are required.')

  console.log('📄 Task:', taskPath)
  console.log(`🤖 LLM: ${model} @ ${baseURL}\n`)

  // ⭐ The core call — the entire public API for running a YAML task.
  // runYamlTask owns the full browser lifecycle: launch → navigate →
  // LLM-driven execution → report → close. The caller never touches puppeteer.
  const { report } = await runYamlTask({
    file: taskPath,
    llm: {
      baseURL,
      model,
      apiKey: process.env.LLM_API_KEY ?? 'sk-46885bdf96704198aed3fb7705d2877c',
    },
    launch: {
      headless: process.env.HEADED === '1' ? false : true,
      ...(process.env.CHROME_PATH && { executablePath: process.env.CHROME_PATH }),
    },
  })

  console.log('\n========== Test Report ==========')
  const s = report.summary ?? { total: 0, passed: 0, failed: 0 }
  console.log(`Total: ${s.total}  Passed: ${s.passed}  Failed: ${s.failed}`)
  for (const task of report.tasks ?? []) {
    console.log(`\n## ${task.name}`)
    for (const step of task.steps ?? []) {
      const icon = step.status === 'passed' ? '✓' : step.status === 'failed' ? '✗' : '·'
      console.log(`  ${icon} [${step.type ?? '?'}] ${step.instruction ?? ''}`)
      if (step.error) console.log(`      ${step.error}`)
    }
  }
  process.exitCode = s.failed ? 1 : 0
}

main().catch((err) => {
  console.error('Example crashed:', err)
  process.exitCode = 1
})
