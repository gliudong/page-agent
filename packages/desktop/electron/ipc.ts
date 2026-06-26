/**
 * IPC handlers for agent lifecycle + batch execution + event forwarding.
 *
 * Two execution modes:
 * - Single task (agent:run/stop) — backward-compatible with v0.1, one task at a time.
 * - Batch (batch:run/stop + task:stop) — v0.2, sequential queue with shared browser.
 *
 * Store handlers cover: LLM config, Chrome path, saved tasks, run history, batch settings.
 */
import {
  type RunYamlTaskLaunchOptions,
  type RunYamlTaskLlmConfig,
  runYamlTask,
} from '@page-test/puppeteer-controller'
import { type BrowserWindow, ipcMain } from 'electron'

import { type BatchCallbacks, BatchRunner, type BatchTask } from './batch-runner.js'
import {
  type LlmConfig,
  type SavedTask,
  type TaskRunRecord,
  addRunRecord,
  addSavedTask,
  deleteSavedTask,
  getBatchSettings,
  getChromePath,
  getLlmConfig,
  getRunHistory,
  getSavedTasks,
  setBatchSettings,
  setChromePath,
  setLlmConfig,
  setSavedTasks,
  updateSavedTask,
} from './store.js'

// Single-task state (v0.1, backward compatible)
let currentAbort: AbortController | null = null
// Batch state (v0.2)
let batchRunner: BatchRunner | null = null

export function registerIpc(mainWindow: BrowserWindow): void {
  const wc = mainWindow.webContents

  // ── Store: LLM ────────────────────────────────────────
  ipcMain.handle('store:get-llm', () => getLlmConfig())
  ipcMain.handle('store:set-llm', (_e, config: LlmConfig) => {
    setLlmConfig(config)
    return true
  })

  // ── Store: Chrome ─────────────────────────────────────
  ipcMain.handle('store:get-chrome', () => getChromePath())
  ipcMain.handle('store:set-chrome', (_e, path: string) => {
    setChromePath(path)
    return true
  })

  // ── Store: Saved Tasks ────────────────────────────────
  ipcMain.handle('store:get-tasks', () => getSavedTasks())
  ipcMain.handle('store:set-tasks', (_e, tasks: SavedTask[]) => {
    setSavedTasks(tasks)
    return true
  })
  ipcMain.handle('store:add-task', (_e, task: SavedTask) => {
    addSavedTask(task)
    return getSavedTasks()
  })
  ipcMain.handle(
    'store:update-task',
    (_e, { id, updates }: { id: string; updates: Partial<Omit<SavedTask, 'id'>> }) => {
      updateSavedTask(id, updates)
      return getSavedTasks()
    }
  )
  ipcMain.handle('store:delete-task', (_e, id: string) => {
    deleteSavedTask(id)
    return getSavedTasks()
  })

  // ── Store: Run History ────────────────────────────────
  ipcMain.handle('store:get-history', () => getRunHistory())

  // ── Store: Batch Settings ─────────────────────────────
  ipcMain.handle('store:get-batch-settings', () => getBatchSettings())
  ipcMain.handle('store:set-batch-settings', (_e, settings: { stopOnError: boolean }) => {
    setBatchSettings(settings)
    return true
  })

  // ── Single Task: run (v0.1, backward compatible) ──────
  ipcMain.handle('agent:run', async (_e, { yaml, llm }: { yaml: string; llm: LlmConfig }) => {
    if (currentAbort || batchRunner?.running) {
      wc.send('agent:error', 'A task or batch is already running.')
      return
    }

    currentAbort = new AbortController()
    const { signal } = currentAbort

    const storedChrome = getChromePath()
    const executablePath = storedChrome || process.env.CHROME_PATH || undefined

    try {
      const result = await runYamlTask({
        yaml,
        llm,
        launch: {
          headless: false,
          ...(executablePath && { executablePath }),
        },
        signal,
        onStatus: (status) => wc.send('agent:status', status),
        onHistory: (history) => wc.send('agent:history', history),
        onActivity: (activity) => wc.send('agent:activity', activity),
      })

      wc.send('agent:report', result.report)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (msg !== 'Task aborted' && !(err instanceof Error && err.name === 'AbortError')) {
        wc.send('agent:error', msg)
      }
    } finally {
      currentAbort = null
    }
  })

  // ── Single Task: stop ─────────────────────────────────
  ipcMain.handle('agent:stop', () => {
    if (currentAbort) {
      currentAbort.abort()
      currentAbort = null
    }
  })

  // ── Batch: run ────────────────────────────────────────
  ipcMain.handle(
    'batch:run',
    async (
      _e,
      {
        tasks,
        llm,
        stopOnError,
      }: { tasks: BatchTask[]; llm: RunYamlTaskLlmConfig; stopOnError: boolean }
    ) => {
      if (batchRunner?.running || currentAbort) {
        wc.send('batch:complete', {
          totalTasks: 0,
          passed: 0,
          failed: 0,
          errored: 0,
          aborted: 0,
          durationMs: 0,
          results: [],
          error: 'A task or batch is already running.',
        })
        return
      }

      const storedChrome = getChromePath()
      const executablePath = storedChrome || process.env.CHROME_PATH || undefined

      const launchOptions: RunYamlTaskLaunchOptions = {
        headless: false,
        ...(executablePath && { executablePath }),
      }

      batchRunner = new BatchRunner()

      const callbacks: BatchCallbacks = {
        onTaskStatus: (taskId, status) => wc.send('batch:task-status', { taskId, status }),
        onTaskHistory: (taskId, history) => wc.send('batch:task-history', { taskId, history }),
        onTaskActivity: (taskId, activity) => wc.send('batch:task-activity', { taskId, activity }),
        onTaskReport: (taskId, report) => wc.send('batch:task-report', { taskId, report }),
        onTaskError: (taskId, error) => wc.send('batch:task-error', { taskId, error }),
        onBatchComplete: (summary) => {
          // Persist run records to history
          for (const r of summary.results) {
            const task = tasks.find((t) => t.id === r.taskId)
            const record: TaskRunRecord = {
              id: `${r.taskId}-${Date.now()}`,
              taskId: r.taskId,
              taskName: task?.name ?? 'unknown',
              status: r.status as TaskRunRecord['status'],
              startedAt: new Date(Date.now() - r.durationMs).toISOString(),
              completedAt: new Date().toISOString(),
              durationMs: r.durationMs,
              report: r.report,
              error: r.error,
            }
            addRunRecord(record)
          }
          wc.send('batch:complete', summary)
        },
      }

      try {
        await batchRunner.run(tasks, { stopOnError, launchOptions, llm }, callbacks)
      } finally {
        batchRunner = null
      }
    }
  )

  // ── Batch: stop entire batch ──────────────────────────
  ipcMain.handle('batch:stop', () => {
    batchRunner?.stopBatch()
  })

  // ── Batch: stop current task only (continue to next) ──
  ipcMain.handle('task:stop', () => {
    batchRunner?.stopCurrentTask()
  })
}
