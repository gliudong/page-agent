/**
 * Persistent storage for the desktop app using electron-store.
 *
 * MVP stores only LLM configuration. The schema is designed to extend to
 * history, saved tasks, and settings in future versions without migration.
 */
import Store from 'electron-store'

export interface LlmConfig {
  baseURL: string
  model: string
  apiKey: string
}

export interface StoreSchema {
  llm: LlmConfig
  // Future fields (not implemented in MVP):
  // history: TaskRunRecord[]
  // savedTasks: { name: string; yaml: string }[]
  // settings: { theme: 'light' | 'dark'; windowBounds?: { x: number; y: number; width: number; height: number } }
}

export const store = new Store<StoreSchema>({
  name: 'page-agent-desktop',
  defaults: {
    llm: { baseURL: '', model: '', apiKey: '' },
  },
})

export function getLlmConfig(): LlmConfig {
  return store.get('llm')
}

export function setLlmConfig(config: LlmConfig): void {
  store.set('llm', config)
}
