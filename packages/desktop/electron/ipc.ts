/**
 * IPC handlers for agent lifecycle + event forwarding.
 *
 * The main process runs `runYamlTask` from @page-test/puppeteer-controller
 * (which uses puppeteer → spawns a separate headed Chrome window). Events
 * from the agent loop (statuschange/historychange/activity) are forwarded
 * to the renderer via webContents.send.
 *
 * One task at a time — `currentController` tracks the active AbortController
 * so the "stop" button can cancel it.
 */
import { runYamlTask } from '@page-test/puppeteer-controller'
import { type BrowserWindow, ipcMain } from 'electron'

import { type LlmConfig, getLlmConfig, setLlmConfig } from './store.js'

let currentAbort: AbortController | null = null

export function registerIpc(mainWindow: BrowserWindow): void {
  // ── Store ──────────────────────────────────────────────
  ipcMain.handle('store:get-llm', () => getLlmConfig())
  ipcMain.handle('store:set-llm', (_e, config: LlmConfig) => {
    setLlmConfig(config)
    return true
  })

  // ── Agent: run ─────────────────────────────────────────
  ipcMain.handle('agent:run', async (_e, { yaml, llm }: { yaml: string; llm: LlmConfig }) => {
    if (currentAbort) {
      mainWindow.webContents.send('agent:error', 'A task is already running.')
      return
    }

    currentAbort = new AbortController()
    const { signal } = currentAbort

    // Detect system Chrome for executablePath (puppeteer's bundled one
    // may not be downloaded). On macOS/Linux the common paths are tried.
    const executablePath = process.env.CHROME_PATH || undefined

    try {
      const result = await runYamlTask({
        yaml,
        llm,
        launch: {
          // Desktop app: always show the browser window so the user can
          // watch what the agent is doing.
          headless: false,
          ...(executablePath && { executablePath }),
        },
        signal,
        onStatus: (status) => {
          mainWindow.webContents.send('agent:status', status)
        },
        onHistory: (history) => {
          mainWindow.webContents.send('agent:history', history)
        },
        onActivity: (activity) => {
          mainWindow.webContents.send('agent:activity', activity)
        },
      })

      mainWindow.webContents.send('agent:report', result.report)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      // AbortError is expected when the user clicks "stop" — don't treat as error.
      if (msg !== 'Task aborted' && !(err instanceof Error && err.name === 'AbortError')) {
        mainWindow.webContents.send('agent:error', msg)
      }
    } finally {
      currentAbort = null
    }
  })

  // ── Agent: stop ────────────────────────────────────────
  ipcMain.handle('agent:stop', () => {
    if (currentAbort) {
      currentAbort.abort()
      currentAbort = null
    }
  })
}
