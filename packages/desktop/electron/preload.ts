/**
 * Preload script — runs in an isolated context bridging main ↔ renderer.
 *
 * Exposes a minimal, typed API on `window.electronAPI` that the React renderer
 * uses. No Node APIs leak to the renderer (security best practice).
 *
 * v0.2: adds batch IPC (batchRun/batchStop/taskStop) + saved tasks / history.
 */
import { contextBridge, ipcRenderer } from 'electron'

const api = {
  // ── Single task (v0.1) ────────────────────────────────
  run: (yaml: string, llm: { baseURL: string; model: string; apiKey: string }) =>
    ipcRenderer.invoke('agent:run', { yaml, llm }),
  stop: () => ipcRenderer.invoke('agent:stop'),
  onStatus: makeListener<'agent:status', string>('agent:status'),
  onHistory: makeListener<'agent:history', unknown[]>('agent:history'),
  onActivity: makeListener<'agent:activity', unknown>('agent:activity'),
  onReport: makeListener<'agent:report', unknown>('agent:report'),
  onError: makeListener<'agent:error', string>('agent:error'),

  // ── Batch (v0.2) ──────────────────────────────────────
  batchRun: (
    tasks: { id: string; name: string; yaml: string }[],
    llm: { baseURL: string; model: string; apiKey: string },
    stopOnError: boolean
  ) => ipcRenderer.invoke('batch:run', { tasks, llm, stopOnError }),
  batchStop: () => ipcRenderer.invoke('batch:stop'),
  taskStop: () => ipcRenderer.invoke('task:stop'),
  onBatchTaskStatus: makeListener<'batch:task-status', { taskId: string; status: string }>(
    'batch:task-status'
  ),
  onBatchTaskHistory: makeListener<'batch:task-history', { taskId: string; history: unknown[] }>(
    'batch:task-history'
  ),
  onBatchTaskActivity: makeListener<'batch:task-activity', { taskId: string; activity: unknown }>(
    'batch:task-activity'
  ),
  onBatchTaskReport: makeListener<'batch:task-report', { taskId: string; report: unknown }>(
    'batch:task-report'
  ),
  onBatchTaskError: makeListener<'batch:task-error', { taskId: string; error: string }>(
    'batch:task-error'
  ),
  onBatchComplete: makeListener<'batch:complete', unknown>('batch:complete'),

  // ── Store: config ─────────────────────────────────────
  getLlmConfig: () => ipcRenderer.invoke('store:get-llm'),
  setLlmConfig: (config: { baseURL: string; model: string; apiKey: string }) =>
    ipcRenderer.invoke('store:set-llm', config),
  getChromePath: () => ipcRenderer.invoke('store:get-chrome'),
  setChromePath: (path: string) => ipcRenderer.invoke('store:set-chrome', path),

  // ── Store: tasks ──────────────────────────────────────
  getSavedTasks: () => ipcRenderer.invoke('store:get-tasks'),
  setSavedTasks: (tasks: unknown[]) => ipcRenderer.invoke('store:set-tasks', tasks),
  addSavedTask: (task: { id: string; name: string; yaml: string; createdAt: string }) =>
    ipcRenderer.invoke('store:add-task', task),
  updateSavedTask: (id: string, updates: { name?: string; yaml?: string }) =>
    ipcRenderer.invoke('store:update-task', { id, updates }),
  deleteSavedTask: (id: string) => ipcRenderer.invoke('store:delete-task', id),

  // ── Store: history ────────────────────────────────────
  getRunHistory: () => ipcRenderer.invoke('store:get-history'),

  // ── Store: batch settings ─────────────────────────────
  getBatchSettings: () => ipcRenderer.invoke('store:get-batch-settings'),
  setBatchSettings: (settings: { stopOnError: boolean }) =>
    ipcRenderer.invoke('store:set-batch-settings', settings),
}

export type DesktopApi = typeof api

contextBridge.exposeInMainWorld('electronAPI', api)

// ── Helper: typed IPC event listener factory ──────────────
// Each listener returns an unsubscribe function for React useEffect cleanup.
function makeListener<K extends string, T>(channel: K) {
  return (cb: (data: T) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: T) => cb(data)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  }
}
