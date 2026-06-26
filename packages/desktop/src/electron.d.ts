/**
 * Type declarations for the window.electronAPI bridge exposed by preload.ts.
 * In production this is injected via contextBridge; these declarations make
 * TypeScript aware of it in the renderer.
 */
export {}

declare global {
  interface Window {
    electronAPI: {
      run: (yaml: string, llm: { baseURL: string; model: string; apiKey: string }) => Promise<void>
      stop: () => Promise<void>

      onStatus: (cb: (status: string) => void) => () => void
      onHistory: (cb: (history: unknown[]) => void) => () => void
      onActivity: (cb: (activity: unknown) => void) => () => void
      onReport: (cb: (report: unknown) => void) => () => void
      onError: (cb: (error: string) => void) => () => void

      getLlmConfig: () => Promise<{ baseURL: string; model: string; apiKey: string }>
      setLlmConfig: (config: { baseURL: string; model: string; apiKey: string }) => Promise<boolean>
      getChromePath: () => Promise<string>
      setChromePath: (path: string) => Promise<boolean>
    }
  }
}
