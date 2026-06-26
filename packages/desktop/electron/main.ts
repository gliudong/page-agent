/**
 * Electron main process entry point.
 *
 * Creates the BrowserWindow, loads the renderer (dev server or built HTML),
 * and registers IPC handlers for agent control.
 */
// MUST be first — sets up __dirname/__filename globals for bundled CommonJS deps.
import { BrowserWindow, app } from 'electron'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import './globals.js'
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
      // Preload is built as CJS (.cjs) since it uses require('electron').
      preload: join(__dirname, 'preload.cjs'),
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
