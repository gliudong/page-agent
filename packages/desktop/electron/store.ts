/**
 * Persistent storage for the desktop app using electron-store.
 *
 * v0.2 schema: LLM config + Chrome path + saved tasks + run history + batch settings.
 */
import Store from 'electron-store'

export interface LlmConfig {
  baseURL: string
  model: string
  apiKey: string
}

export interface SavedTask {
  id: string
  name: string
  yaml: string
  createdAt: string
}

export interface TaskRunRecord {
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

export interface StoreSchema {
  llm: LlmConfig
  chromePath: string
  savedTasks: SavedTask[]
  runHistory: TaskRunRecord[]
  batchSettings: { stopOnError: boolean }
  // Future fields (not implemented yet):
  // schedules: { id: string; cron: string; taskIds: string[] }[]
  // settings: { theme: 'light' | 'dark'; windowBounds?: { x: number; y: number; width: number; height: number } }
}

/** Cap run history to prevent unbounded growth. */
const MAX_HISTORY = 200

export const store = new Store<StoreSchema>({
  name: 'page-agent-desktop',
  defaults: {
    llm: { baseURL: '', model: '', apiKey: '' },
    chromePath: '',
    savedTasks: [],
    runHistory: [],
    batchSettings: { stopOnError: false },
  },
})

// ── LLM ──────────────────────────────────────────────
export function getLlmConfig(): LlmConfig {
  return store.get('llm')
}

export function setLlmConfig(config: LlmConfig): void {
  store.set('llm', config)
}

// ── Chrome ───────────────────────────────────────────
export function getChromePath(): string {
  return store.get('chromePath')
}

export function setChromePath(path: string): void {
  store.set('chromePath', path)
}

// ── Saved Tasks ──────────────────────────────────────
export function getSavedTasks(): SavedTask[] {
  return store.get('savedTasks')
}

export function setSavedTasks(tasks: SavedTask[]): void {
  store.set('savedTasks', tasks)
}

export function addSavedTask(task: SavedTask): void {
  const tasks = getSavedTasks()
  tasks.push(task)
  store.set('savedTasks', tasks)
}

export function updateSavedTask(id: string, updates: Partial<Omit<SavedTask, 'id'>>): void {
  const tasks = getSavedTasks()
  const idx = tasks.findIndex((t) => t.id === id)
  if (idx >= 0) {
    tasks[idx] = { ...tasks[idx], ...updates }
    store.set('savedTasks', tasks)
  }
}

export function deleteSavedTask(id: string): void {
  const tasks = getSavedTasks().filter((t) => t.id !== id)
  store.set('savedTasks', tasks)
}

// ── Run History ──────────────────────────────────────
export function getRunHistory(): TaskRunRecord[] {
  return store.get('runHistory')
}

export function addRunRecord(record: TaskRunRecord): void {
  const history = getRunHistory()
  history.unshift(record) // newest first
  if (history.length > MAX_HISTORY) history.length = MAX_HISTORY
  store.set('runHistory', history)
}

// ── Batch Settings ───────────────────────────────────
export function getBatchSettings(): { stopOnError: boolean } {
  return store.get('batchSettings')
}

export function setBatchSettings(settings: { stopOnError: boolean }): void {
  store.set('batchSettings', settings)
}
