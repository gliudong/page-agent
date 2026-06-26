/**
 * Type declarations for the window.electronAPI bridge exposed by preload.ts.
 * In production this is injected via contextBridge; these declarations make
 * TypeScript aware of it in the renderer.
 */
export {}

interface SavedTask {
  id: string
  name: string
  yaml: string
  createdAt: string
}

interface TaskRunRecord {
  id: string
  taskId: string
  taskName: string
  status: 'passed' | 'failed' | 'error' | 'aborted'
  startedAt: string
  completedAt: string
  durationMs: number
  report?: unknown
  error?: string
}

interface BatchSummary {
  totalTasks: number
  passed: number
  failed: number
  errored: number
  aborted: number
  durationMs: number
  results: {
    taskId: string
    status: string
    report?: unknown
    error?: string
    durationMs: number
  }[]
  error?: string
}

declare global {
  interface Window {
    electronAPI: {
      // Single task (v0.1)
      run: (yaml: string, llm: { baseURL: string; model: string; apiKey: string }) => Promise<void>
      stop: () => Promise<void>
      onStatus: (cb: (status: string) => void) => () => void
      onHistory: (cb: (history: unknown[]) => void) => () => void
      onActivity: (cb: (activity: unknown) => void) => () => void
      onReport: (cb: (report: unknown) => void) => () => void
      onError: (cb: (error: string) => void) => () => void

      // Batch (v0.2)
      batchRun: (
        tasks: { id: string; name: string; yaml: string }[],
        llm: { baseURL: string; model: string; apiKey: string },
        stopOnError: boolean
      ) => Promise<void>
      batchStop: () => Promise<void>
      taskStop: () => Promise<void>
      onBatchTaskStatus: (cb: (data: { taskId: string; status: string }) => void) => () => void
      onBatchTaskHistory: (cb: (data: { taskId: string; history: unknown[] }) => void) => () => void
      onBatchTaskActivity: (cb: (data: { taskId: string; activity: unknown }) => void) => () => void
      onBatchTaskReport: (cb: (data: { taskId: string; report: unknown }) => void) => () => void
      onBatchTaskError: (cb: (data: { taskId: string; error: string }) => void) => () => void
      onBatchComplete: (cb: (summary: BatchSummary) => void) => () => void

      // Store: config
      getLlmConfig: () => Promise<{ baseURL: string; model: string; apiKey: string }>
      setLlmConfig: (config: { baseURL: string; model: string; apiKey: string }) => Promise<boolean>
      getChromePath: () => Promise<string>
      setChromePath: (path: string) => Promise<boolean>

      // Store: tasks
      getSavedTasks: () => Promise<SavedTask[]>
      setSavedTasks: (tasks: SavedTask[]) => Promise<boolean>
      addSavedTask: (task: SavedTask) => Promise<SavedTask[]>
      updateSavedTask: (
        id: string,
        updates: { name?: string; yaml?: string }
      ) => Promise<SavedTask[]>
      deleteSavedTask: (id: string) => Promise<SavedTask[]>

      // Store: history
      getRunHistory: () => Promise<TaskRunRecord[]>

      // Store: batch settings
      getBatchSettings: () => Promise<{ stopOnError: boolean }>
      setBatchSettings: (settings: { stopOnError: boolean }) => Promise<boolean>
    }
  }
}
