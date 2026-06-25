/**
 * Node-side YAML task runner.
 *
 * Bridges the existing YAML test DSL (the same format consumed by the
 * browser-side `PageAgent.runTest`) to the Puppeteer-driven `PageAgentCore`,
 * so a `demo.yaml` file can be executed end-to-end from Node — no browser
 * extension required.
 *
 * Pipeline (mirrors `PageAgent.runTest`, packages/page-agent/src/PageAgent.ts):
 *   read yaml → parseTestSpec → launch browser → page.goto →
 *   new PuppeteerController → new PageAgentCore → register testing tools →
 *   testSpecToPrompt → agent.execute → historyToReport → cleanup
 *
 * @see docs/yaml-test-dsl-spec.md for the YAML schema
 * @see demo.yaml at repo root for a worked example
 */
import {
  PageAgentCore,
  assert,
  historyToReport,
  parseTestSpec,
  query,
  testSpecToPrompt,
  wait_for_condition,
} from '@page-test/core'
import type { HistoricalEvent, TestReport, TestSpec } from '@page-test/core'
import { readFileSync } from 'node:fs'
import puppeteer from 'puppeteer'

import { PuppeteerController } from './PuppeteerController'

/** LLM endpoint configuration. Required: baseURL + model. */
export interface RunYamlTaskLlmConfig {
  baseURL: string
  model: string
  apiKey?: string
}

/**
 * Puppeteer launch options exposed by the runner.
 * Defaults to `{ headless: true }`. Pass `executablePath` to point at a
 * system Chrome when puppeteer's bundled Chromium is unavailable.
 */
export interface RunYamlTaskLaunchOptions {
  headless?: boolean
  executablePath?: string
  devtools?: boolean
  /** Pass `null` to use the natural viewport size (puppeteer default). */
  defaultViewport?: null
  /** Extra chrome flags, e.g. `['--no-sandbox']`. */
  args?: string[]
  /**
   * Path to an existing Chrome user data directory, e.g.
   * `~/Library/Application Support/Google/Chrome`. Combined with
   * `profileDirectory`, lets the agent reuse a logged-in profile (cookies,
   * sessions, extensions). When set, `headless` defaults to `false` — Chrome
   * refuses to start headless against a profile already in use, and profile
   * data can corrupt under headless.
   *
   * ⚠️ Close the regular Chrome that uses this profile first, or pass a COPY
   * of the user data dir — Chrome locks the profile while running.
   */
  userDataDir?: string
  /**
   * Subfolder name under `userDataDir`, e.g. `Profile 1` / `Default`.
   * Required to target a named profile (e.g. "JCLocal"); omit to use Default.
   */
  profileDirectory?: string
}

/** Agent-level options forwarded to PageAgentCore. */
export interface RunYamlTaskAgentOptions {
  maxSteps?: number
  language?: 'en-US' | 'zh-CN'
  stepDelay?: number
}

export interface RunYamlTaskControllerOptions {
  /** -1 = full page, 0 = viewport only, positive = expand by N px. */
  viewportExpansion?: number
}

export interface RunYamlTaskOptions {
  /**
   * Path to a YAML file. Mutually exclusive with `yaml`; exactly one is required.
   */
  file?: string
  /**
   * YAML content as a string. Mutually exclusive with `file`.
   */
  yaml?: string
  /** LLM configuration (required). */
  llm: RunYamlTaskLlmConfig
  /** Browser launch options. Default: `{ headless: true }`. */
  launch?: RunYamlTaskLaunchOptions
  /** Agent tuning options. */
  agent?: RunYamlTaskAgentOptions
  /** PuppeteerController options. */
  controller?: RunYamlTaskControllerOptions
  /**
   * Extra wait after `page.goto` before handing control to the agent, in ms.
   * Gives SPAs time to render. Default 1000.
   */
  navigateWaitMs?: number
  /**
   * AbortSignal to cancel the task. When aborted, the agent loop stops and
   * the browser is closed in the finally block. The returned promise rejects
   * with an AbortError.
   */
  signal?: AbortSignal
  /** Called on each status change: 'idle' | 'running' | 'completed' | 'error'. */
  onStatus?: (status: string) => void
  /** Called on each new/updated history event (agent step appended). */
  onHistory?: (history: HistoricalEvent[]) => void
  /** Called on transient activity (thinking / executing tool / retry / error). */
  onActivity?: (activity: unknown) => void
}

export interface RunYamlTaskResult {
  /** Structured test report (same shape as browser-side `runTest`). */
  report: TestReport
  /** Raw agent history events for custom post-processing. */
  rawHistory: HistoricalEvent[]
}

/**
 * Execute a YAML test task file with a Puppeteer-driven PageAgent.
 *
 * The runner owns the full browser lifecycle: it launches puppeteer, navigates
 * to `spec.web.url` (if any), runs the agent, and closes the browser in a
 * `finally` block — even on failure.
 *
 * @throws if neither `file` nor `yaml` is provided, or if the YAML fails validation.
 *
 * @example
 * ```ts
 * import { runYamlTask } from '@page-test/puppeteer-controller'
 *
 * const { report } = await runYamlTask({
 *   file: './demo.yaml',
 *   llm: {
 *     baseURL: process.env.LLM_BASE_URL!,
 *     model: process.env.LLM_MODEL_NAME!,
 *     apiKey: process.env.LLM_API_KEY,
 *   },
 *   launch: { headless: false },
 * })
 * console.log(report.summary)
 * ```
 */
export async function runYamlTask(options: RunYamlTaskOptions): Promise<RunYamlTaskResult> {
  // 1. Resolve YAML content
  if (!options.file && !options.yaml) {
    throw new Error('runYamlTask: either `file` or `yaml` must be provided.')
  }
  if (options.file && options.yaml) {
    throw new Error('runYamlTask: `file` and `yaml` are mutually exclusive.')
  }
  const yamlContent = options.file ? readFileSync(options.file, 'utf8') : options.yaml!

  // 2. Parse + validate
  const parseResult = parseTestSpec(yamlContent)
  if (!parseResult.success || !parseResult.spec) {
    throw new Error(`Invalid test DSL: ${parseResult.errors?.join(', ')}`)
  }
  const spec: TestSpec = parseResult.spec

  // 3. Launch browser — default headless. Omit executablePath when not set so
  //    puppeteer falls back to its bundled Chromium.
  const launchOpts = options.launch ?? {}

  // When reusing an existing Chrome profile, Chrome refuses to start headless
  // against a profile (and the user almost always wants to see it). Default
  // to headed unless the caller explicitly forces headless.
  const usingProfile = Boolean(launchOpts.userDataDir)
  const headless = launchOpts.headless ?? (usingProfile ? false : true)

  // Translate profile reuse into Chrome flags. We pass --user-data-dir as a
  // CLI arg (NOT puppeteer's `userDataDir` launch option, which would create
  // a fresh empty dir and ignore the existing profile).
  const extraArgs: string[] = [...(launchOpts.args ?? [])]
  if (launchOpts.userDataDir) {
    extraArgs.push(`--user-data-dir=${launchOpts.userDataDir}`)
    if (launchOpts.profileDirectory) {
      extraArgs.push(`--profile-directory=${launchOpts.profileDirectory}`)
    }
  }

  const launchArgs: Parameters<typeof puppeteer.launch>[0] = {
    headless,
    defaultViewport: launchOpts.defaultViewport ?? null,
    args: extraArgs,
  }
  if (launchOpts.executablePath) {
    launchArgs.executablePath = launchOpts.executablePath
  }
  if (launchOpts.devtools) {
    launchArgs.devtools = true
  }

  const browser = await puppeteer.launch(launchArgs)

  try {
    const page = await browser.newPage()

    // 4. Construct controller AND await init() BEFORE navigating.
    //    `evaluateOnNewDocument` only fires on the *next* navigation, so it
    //    must be registered before `page.goto` runs. If we navigated first,
    //    the first page would load without `window.__pageAgent*` and the
    //    agent's first observation would crash with
    //    `__pageAgentUpdateTree is not a function`.
    const controller = new PuppeteerController(page, options.controller ?? {})
    await controller.init()

    // 5. Navigate — the agent has no `navigate` tool, so the runner performs
    //    the initial `page.goto` for `spec.web.url`. This satisfies the
    //    "Navigate to:" line that `testSpecToPrompt` emits. Because init()
    //    registered the bundle via evaluateOnNewDocument, the helpers will be
    //    present on this freshly-loaded document.
    if (spec.web?.url) {
      await page.goto(spec.web.url, { waitUntil: 'domcontentloaded' })
      const waitMs = options.navigateWaitMs ?? 1000
      if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs))
    }

    // 6. Construct agent
    const agent = new PageAgentCore({
      baseURL: options.llm.baseURL,
      model: options.llm.model,
      apiKey: options.llm.apiKey ?? '',
      language: options.agent?.language,
      maxSteps: options.agent?.maxSteps,
      stepDelay: options.agent?.stepDelay,
      pageController: controller,
    })

    // 6.5 Wire event callbacks (statuschange / historychange / activity).
    //    These forward PageAgentCore's EventTarget events to the caller's
    //    callbacks so a GUI (e.g. Electron renderer) can show live progress.
    if (options.onStatus) {
      agent.addEventListener('statuschange', () => options.onStatus!(agent.status))
    }
    if (options.onHistory) {
      agent.addEventListener('historychange', () => options.onHistory!([...agent.history]))
    }
    if (options.onActivity) {
      agent.addEventListener('activity', (e) => options.onActivity!((e as CustomEvent).detail))
    }

    // 6.6 AbortSignal: check before execute + listen for abort during execute.
    //    PageAgentCore doesn't natively accept AbortSignal, so we check it
    //    before starting and race the execute against the abort event.
    if (options.signal?.aborted) {
      throw new DOMException('Task aborted before start', 'AbortError')
    }

    // 7. Register testing tools (parity with PageAgent.runTest:147-150).
    //    Without these, aiAssert / aiQuery / aiWaitFor steps would have no
    //    backing tool and the agent could not satisfy them.
    agent.tools.set('assert', assert)
    agent.tools.set('query', query)
    agent.tools.set('wait_for_condition', wait_for_condition)

    try {
      // 8. DSL → natural-language prompt
      const prompt = testSpecToPrompt(spec)

      // 9. Execute — race against abort signal if provided
      let result
      if (options.signal) {
        // When aborted, stop the agent (it breaks the Re-Act loop) and reject.
        const abortPromise = new Promise<never>((_, reject) => {
          options.signal!.addEventListener('abort', () => {
            agent.stop()
            reject(new DOMException('Task aborted', 'AbortError'))
          })
        })
        result = await Promise.race([agent.execute(prompt), abortPromise])
      } else {
        result = await agent.execute(prompt)
      }

      // 10. History → structured report
      const report = historyToReport(result.history, spec)

      return { report, rawHistory: result.history }
    } finally {
      // 11. Dispose agent (does NOT close the browser — we do that below).
      try {
        agent.dispose()
      } catch {
        /* swallow: best-effort cleanup */
      }
    }
  } finally {
    // 12. Always close the browser, even on error.
    await browser.close().catch(() => {
      /* swallow: best-effort cleanup */
    })
  }
}
