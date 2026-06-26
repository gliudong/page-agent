/**
 * Preload script — runs in an isolated context bridging main ↔ renderer.
 *
 * Exposes a minimal, typed API on `window.electronAPI` that the React renderer
 * uses. No Node APIs leak to the renderer (security best practice).
 */
import { contextBridge, ipcRenderer } from 'electron'

const api = {
  // Agent control
  run: (yaml: string, llm: { baseURL: string; model: string; apiKey: string }) =>
    ipcRenderer.invoke('agent:run', { yaml, llm }),
  stop: () => ipcRenderer.invoke('agent:stop'),

  // Agent events (main → renderer)
  onStatus: (cb: (status: string) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: string) => cb(data)
    ipcRenderer.on('agent:status', handler)
    return () => ipcRenderer.removeListener('agent:status', handler)
  },
  onHistory: (cb: (history: unknown[]) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: unknown[]) => cb(data)
    ipcRenderer.on('agent:history', handler)
    return () => ipcRenderer.removeListener('agent:history', handler)
  },
  onActivity: (cb: (activity: unknown) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data)
    ipcRenderer.on('agent:activity', handler)
    return () => ipcRenderer.removeListener('agent:activity', handler)
  },
  onReport: (cb: (report: unknown) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data)
    ipcRenderer.on('agent:report', handler)
    return () => ipcRenderer.removeListener('agent:report', handler)
  },
  onError: (cb: (error: string) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: string) => cb(data)
    ipcRenderer.on('agent:error', handler)
    return () => ipcRenderer.removeListener('agent:error', handler)
  },

  // Store (persistent config)
  getLlmConfig: () => ipcRenderer.invoke('store:get-llm'),
  setLlmConfig: (config: { baseURL: string; model: string; apiKey: string }) =>
    ipcRenderer.invoke('store:set-llm', config),
  getChromePath: () => ipcRenderer.invoke('store:get-chrome'),
  setChromePath: (path: string) => ipcRenderer.invoke('store:set-chrome', path),
}

export type DesktopApi = typeof api

contextBridge.exposeInMainWorld('electronAPI', api)
