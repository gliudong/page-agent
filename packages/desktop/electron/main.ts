/**
 * Electron main process entry point.
 *
 * Creates the BrowserWindow, loads the renderer (dev server or built HTML),
 * and registers IPC handlers for agent control.
 */
import { BrowserWindow, app } from 'electron'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { registerIpc } from './ipc.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

const isDev = !app.isPackaged

let mainWindow: BrowserWindow | null = null

async function createWindow(): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 1000,
    title: 'page-agent',
    webPreferences: {
      // vite-plugin-electron outputs preload as ESM (.mjs) since this package
      // is "type": "module".
      preload: join(__dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  registerIpc(mainWindow)

  // Dev: load from the vite dev server. Prod: load built index.html.
  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    await mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    await mainWindow.loadFile(join(__dirname, '../dist/renderer/index.html'))
  }
}

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  // On macOS, keep the app running unless explicitly quit.
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
