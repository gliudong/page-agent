/**
 * Node-side YAML task runner.
 *
 * Bridges the existing YAML test DSL (the same format consumed by the
 * browser-side `PageAgent.runTest`) to the Puppeteer-driven `PageAgentCore`,
 * so a `demo.yaml` file can be executed end-to-end from Node — no browser
 * extension required.
 *
 * Two entry points:
 * - `runYamlTask(options)` — convenience: launches + closes its own browser.
 * - `runYamlTaskOnBrowser(browser, options)` — core logic on an EXISTING
 *   browser. Used by BatchRunner to share one browser across many tasks.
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
import type { Browser } from 'puppeteer'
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
  /** Browser launch options. Default: `{ headless: true }`. Ignored by runYamlTaskOnBrowser. */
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
 * Build puppeteer launch arguments from RunYamlTaskLaunchOptions.
 * Shared by runYamlTask and BatchRunner so they launch browsers identically.
 */
export function buildLaunchArgs(
  launchOpts: RunYamlTaskLaunchOptions
): Parameters<typeof puppeteer.launch>[0] {
  const usingProfile = Boolean(launchOpts.userDataDir)
  const headless = launchOpts.headless ?? (usingProfile ? false : true)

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
  return launchArgs
}

/** Resolve + validate YAML, returning the parsed spec. Shared by both entry points. */
function resolveSpec(options: RunYamlTaskOptions): TestSpec {
  if (!options.file && !options.yaml) {
    throw new Error('runYamlTask: either `file` or `yaml` must be provided.')
  }
  if (options.file && options.yaml) {
    throw new Error('runYamlTask: `file` and `yaml` are mutually exclusive.')
  }
  const yamlContent = options.file ? readFileSync(options.file, 'utf8') : options.yaml!
  const parseResult = parseTestSpec(yamlContent)
  if (!parseResult.success || !parseResult.spec) {
    throw new Error(`Invalid test DSL: ${parseResult.errors?.join(', ')}`)
  }
  return parseResult.spec
}

/**
 * Core task execution logic on an EXISTING browser. Does NOT launch or close
 * the browser — the caller owns the browser lifecycle (e.g. BatchRunner shares
 * one browser across many tasks).
 *
 * Each call creates a fresh `browser.newPage()`, runs the agent, then closes
 * the page. The browser itself stays open for the next task.
 */
export async function runYamlTaskOnBrowser(
  browser: Browser,
  options: RunYamlTaskOptions
): Promise<RunYamlTaskResult> {
  const spec = resolveSpec(options)
  const page = await browser.newPage()

  try {
    // Construct controller AND await init() BEFORE navigating.
    const controller = new PuppeteerController(page, options.controller ?? {})
    await controller.init()

    // Navigate to spec.web.url — the agent has no navigate tool.
    if (spec.web?.url) {
      await page.goto(spec.web.url, { waitUntil: 'domcontentloaded' })
      const waitMs = options.navigateWaitMs ?? 1000
      if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs))
    }

    // Construct agent
    const agent = new PageAgentCore({
      baseURL: options.llm.baseURL,
      model: options.llm.model,
      apiKey: options.llm.apiKey ?? '',
      language: options.agent?.language,
      maxSteps: options.agent?.maxSteps,
      stepDelay: options.agent?.stepDelay,
      pageController: controller,
    })

    // Wire event callbacks
    if (options.onStatus) {
      agent.addEventListener('statuschange', () => options.onStatus!(agent.status))
    }
    if (options.onHistory) {
      agent.addEventListener('historychange', () => options.onHistory!([...agent.history]))
    }
    if (options.onActivity) {
      agent.addEventListener('activity', (e) => options.onActivity!((e as CustomEvent).detail))
    }

    // AbortSignal check
    if (options.signal?.aborted) {
      throw new DOMException('Task aborted before start', 'AbortError')
    }

    // Register testing tools
    agent.tools.set('assert', assert)
    agent.tools.set('query', query)
    agent.tools.set('wait_for_condition', wait_for_condition)

    try {
      const prompt = testSpecToPrompt(spec)

      // Execute — race against abort signal if provided
      let result
      if (options.signal) {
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

      const report = historyToReport(result.history, spec)
      return { report, rawHistory: result.history }
    } finally {
      try {
        agent.dispose()
      } catch {
        /* best-effort cleanup */
      }
    }
  } finally {
    // Close the PAGE (not the browser — caller owns that).
    await page.close().catch(() => {
      /* best-effort cleanup */
    })
  }
}

/**
 * Convenience wrapper: launches its own browser, runs the task, closes the
 * browser. For batch execution with a shared browser, use
 * {@link runYamlTaskOnBrowser} instead.
 *
 * @throws if neither `file` nor `yaml` is provided, or if the YAML fails validation.
 */
export async function runYamlTask(options: RunYamlTaskOptions): Promise<RunYamlTaskResult> {
  const browser = await puppeteer.launch(buildLaunchArgs(options.launch ?? {}))
  try {
    return await runYamlTaskOnBrowser(browser, options)
  } finally {
    await browser.close().catch(() => {
      /* best-effort cleanup */
    })
  }
}
