/**
 * BatchRunner — sequential batch execution with a shared long-lived browser.
 *
 * Launches ONE browser at batch start, runs each task via `runYamlTaskOnBrowser`
 * (each task gets a fresh `browser.newPage()`), and closes the browser when
 * the batch finishes or is stopped.
 *
 * Design decisions (v0.2 PRD):
 * - Serial execution (one task at a time). Architecture预留 parallel via per-taskId events.
 * - On failure: continue to next task by default. `stopOnError` aborts the batch.
 * - Per-task AbortController (stopTask stops the current task, batch continues).
 * - Batch-level AbortController (stopBatch stops everything).
 *
 * All events forwarded to callbacks carry `taskId` so the renderer can route
 * progress to the correct task row.
 */
import {
  type RunYamlTaskLaunchOptions,
  type RunYamlTaskLlmConfig,
  buildLaunchArgs,
  runYamlTaskOnBrowser,
} from '@page-test/puppeteer-controller'
import type { Browser } from 'puppeteer'
import puppeteer from 'puppeteer'

export interface BatchTask {
  id: string
  name: string
  yaml: string
}

export interface BatchOptions {
  stopOnError: boolean
  launchOptions: RunYamlTaskLaunchOptions
  llm: RunYamlTaskLlmConfig
}

export type TaskRunStatus = 'pending' | 'running' | 'passed' | 'failed' | 'error' | 'aborted'

export interface BatchTaskResult {
  taskId: string
  status: TaskRunStatus
  report?: unknown
  error?: string
  durationMs: number
}

export interface BatchSummary {
  totalTasks: number
  passed: number
  failed: number
  errored: number
  aborted: number
  durationMs: number
  results: BatchTaskResult[]
}

export interface BatchCallbacks {
  onTaskStatus: (taskId: string, status: TaskRunStatus) => void
  onTaskHistory: (taskId: string, history: unknown[]) => void
  onTaskActivity: (taskId: string, activity: unknown) => void
  onTaskReport: (taskId: string, report: unknown) => void
  onTaskError: (taskId: string, error: string) => void
  onBatchComplete: (summary: BatchSummary) => void
}

export class BatchRunner {
  private browser: Browser | null = null
  private currentTaskAbort: AbortController | null = null
  private batchAbort: AbortController | null = null
  private isRunning = false

  /**
   * Run a batch of tasks sequentially on a shared browser.
   * Returns when all tasks complete (or the batch is stopped).
   */
  async run(tasks: BatchTask[], options: BatchOptions, callbacks: BatchCallbacks): Promise<void> {
    if (this.isRunning) {
      throw new Error('A batch is already running.')
    }

    this.isRunning = true
    this.batchAbort = new AbortController()
    const batchStartTime = Date.now()
    const results: BatchTaskResult[] = []

    // Launch ONE shared browser for the entire batch.
    this.browser = await puppeteer.launch(buildLaunchArgs(options.launchOptions))

    try {
      for (const task of tasks) {
        // Check batch-level abort
        if (this.batchAbort?.signal.aborted) break

        callbacks.onTaskStatus(task.id, 'running')
        this.currentTaskAbort = new AbortController()
        const taskStartTime = Date.now()

        try {
          const result = await runYamlTaskOnBrowser(this.browser, {
            yaml: task.yaml,
            llm: options.llm,
            launch: options.launchOptions, // passed for compatibility, not used by OnBrowser
            signal: this.currentTaskAbort.signal,
            onStatus: (status) => {
              // Map agent status to task status
              if (status === 'completed') callbacks.onTaskStatus(task.id, 'passed')
              else if (status === 'error') callbacks.onTaskStatus(task.id, 'error')
            },
            onHistory: (history) => callbacks.onTaskHistory(task.id, history),
            onActivity: (activity) => callbacks.onTaskActivity(task.id, activity),
          })

          const durationMs = Date.now() - taskStartTime
          callbacks.onTaskReport(task.id, result.report)
          const reportSummary = result.report?.summary
          const taskFailed = reportSummary ? reportSummary.failed > 0 : false
          const status: TaskRunStatus = taskFailed ? 'failed' : 'passed'

          callbacks.onTaskStatus(task.id, status)
          results.push({ taskId: task.id, status, report: result.report, durationMs })

          if (taskFailed && options.stopOnError) {
            // Stop the batch — mark remaining tasks as aborted
            break
          }
        } catch (err) {
          const durationMs = Date.now() - taskStartTime
          const msg = err instanceof Error ? err.message : String(err)
          const isAborted = err instanceof Error && err.name === 'AbortError'

          if (isAborted) {
            // Task was aborted (stopTask or stopBatch)
            if (this.batchAbort?.signal.aborted) {
              // Batch stopped — remaining tasks are aborted
              callbacks.onTaskStatus(task.id, 'aborted')
              results.push({ taskId: task.id, status: 'aborted', durationMs })
              break
            } else {
              // Only this task was stopped — continue to next
              callbacks.onTaskStatus(task.id, 'aborted')
              results.push({ taskId: task.id, status: 'aborted', durationMs })
              continue
            }
          } else {
            callbacks.onTaskError(task.id, msg)
            callbacks.onTaskStatus(task.id, 'error')
            results.push({ taskId: task.id, status: 'error', error: msg, durationMs })

            if (options.stopOnError) break
          }
        } finally {
          this.currentTaskAbort = null
        }
      }
    } finally {
      // Close the shared browser
      await this.browser?.close().catch(() => {
        /* best-effort */
      })
      this.browser = null
      this.batchAbort = null
      this.currentTaskAbort = null
      this.isRunning = false

      // Build + send summary
      const summary: BatchSummary = {
        totalTasks: tasks.length,
        passed: results.filter((r) => r.status === 'passed').length,
        failed: results.filter((r) => r.status === 'failed').length,
        errored: results.filter((r) => r.status === 'error').length,
        aborted: results.filter((r) => r.status === 'aborted').length,
        durationMs: Date.now() - batchStartTime,
        results,
      }
      callbacks.onBatchComplete(summary)
    }
  }

  /** Stop the entire batch. Current task is aborted; remaining tasks are skipped. */
  stopBatch(): void {
    this.batchAbort?.abort()
    this.currentTaskAbort?.abort()
  }

  /** Stop only the current task. The batch continues to the next task. */
  stopCurrentTask(): void {
    this.currentTaskAbort?.abort()
  }

  get running(): boolean {
    return this.isRunning
  }
}
