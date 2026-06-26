/**
 * useBatch — React hook for batch task execution state.
 *
 * Manages:
 * - Saved tasks (CRUD via electron-store)
 * - Per-task runtime status / history / activity / report (keyed by taskId)
 * - Batch-level running state + summary
 * - stopOnError setting
 *
 * Events from the main process (batch:task-status etc.) are routed to
 * per-taskId state so the UI can show each task's progress independently.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

interface SavedTask {
  id: string
  name: string
  yaml: string
  createdAt: string
}

type TaskStatus = 'idle' | 'pending' | 'running' | 'passed' | 'failed' | 'error' | 'aborted'

interface TaskState {
  status: TaskStatus
  history: unknown[]
  activity: unknown
  report: unknown
  error: string | null
}

interface BatchSummary {
  totalTasks: number
  passed: number
  failed: number
  errored: number
  aborted: number
  durationMs: number
  error?: string
}

export function useBatch() {
  const [tasks, setTasks] = useState<SavedTask[]>([])
  const [taskStates, setTaskStates] = useState<Record<string, TaskState>>({})
  const [isRunning, setIsRunning] = useState(false)
  const [summary, setSummary] = useState<BatchSummary | null>(null)
  const [stopOnError, setStopOnError] = useState(false)
  const cleanupRef = useRef<(() => void)[]>([])

  // Load saved tasks + settings on mount
  useEffect(() => {
    void window.electronAPI.getSavedTasks().then(setTasks)
    void window.electronAPI.getBatchSettings().then((s) => setStopOnError(s.stopOnError))
  }, [])

  // Subscribe to batch IPC events
  useEffect(() => {
    const api = window.electronAPI
    const cleanups = [
      api.onBatchTaskStatus(({ taskId, status }) => {
        setTaskStates((prev) => ({
          ...prev,
          [taskId]: { ...defaultTaskState(), ...prev[taskId], status: status as TaskStatus },
        }))
      }),
      api.onBatchTaskHistory(({ taskId, history }) => {
        setTaskStates((prev) => ({
          ...prev,
          [taskId]: { ...defaultTaskState(), ...prev[taskId], history },
        }))
      }),
      api.onBatchTaskActivity(({ taskId, activity }) => {
        setTaskStates((prev) => ({
          ...prev,
          [taskId]: { ...defaultTaskState(), ...prev[taskId], activity },
        }))
      }),
      api.onBatchTaskReport(({ taskId, report }) => {
        setTaskStates((prev) => ({
          ...prev,
          [taskId]: { ...defaultTaskState(), ...prev[taskId], report },
        }))
      }),
      api.onBatchTaskError(({ taskId, error }) => {
        setTaskStates((prev) => ({
          ...prev,
          [taskId]: { ...defaultTaskState(), ...prev[taskId], error },
        }))
      }),
      api.onBatchComplete((s) => {
        setSummary(s)
        setIsRunning(false)
      }),
    ]
    cleanupRef.current = cleanups
    return () => cleanups.forEach((fn) => fn())
  }, [])

  // ── Task CRUD ─────────────────────────────────────────
  const addTask = useCallback(async (name: string, yaml: string) => {
    const task: SavedTask = {
      id: `task-${Date.now()}`,
      name,
      yaml,
      createdAt: new Date().toISOString(),
    }
    const updated = await window.electronAPI.addSavedTask(task)
    setTasks(updated)
  }, [])

  const updateTask = useCallback(async (id: string, updates: { name?: string; yaml?: string }) => {
    const updated = await window.electronAPI.updateSavedTask(id, updates)
    setTasks(updated)
  }, [])

  const deleteTask = useCallback(async (id: string) => {
    const updated = await window.electronAPI.deleteSavedTask(id)
    setTasks(updated)
    setTaskStates((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
  }, [])

  // ── Batch control ─────────────────────────────────────
  const runBatch = useCallback(
    async (llm: { baseURL: string; model: string; apiKey: string }) => {
      if (tasks.length === 0) return
      // Reset all task states to pending
      const freshStates: Record<string, TaskState> = {}
      for (const t of tasks) {
        freshStates[t.id] = { ...defaultTaskState(), status: 'pending' }
      }
      setTaskStates(freshStates)
      setSummary(null)
      setIsRunning(true)
      await window.electronAPI.batchRun(tasks, llm, stopOnError)
    },
    [tasks, stopOnError]
  )

  const stopBatch = useCallback(() => {
    void window.electronAPI.batchStop()
  }, [])

  const stopCurrentTask = useCallback(() => {
    void window.electronAPI.taskStop()
  }, [])

  const toggleStopOnError = useCallback(async (value: boolean) => {
    setStopOnError(value)
    await window.electronAPI.setBatchSettings({ stopOnError: value })
  }, [])

  return {
    tasks,
    taskStates,
    isRunning,
    summary,
    stopOnError,
    addTask,
    updateTask,
    deleteTask,
    runBatch,
    stopBatch,
    stopCurrentTask,
    toggleStopOnError,
  }
}

function defaultTaskState(): TaskState {
  return { status: 'idle', history: [], activity: null, report: null, error: null }
}
