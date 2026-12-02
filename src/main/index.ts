import { mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  protocol,
  screen,
  session,
  shell,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type Rectangle,
  type Session,
} from 'electron'
import type { Result } from '../shared/api'
import { isTheme } from '../shared/theme'
import { TITLE_BAR } from '../shared/title-bar'
import {
  APP_SCHEME,
  APP_URL,
  applySessionPolicy,
  CSP,
  isAppUrl,
  lockContents,
  resolveAsset,
  secureWebPreferences,
} from './security'
import {
  createNote,
  createSubject,
  deleteNote,
  deleteSubject,
  discardNote,
  listNotes,
  listSubjects,
  moveNote,
  readNote,
  renameNote,
  renameSubject,
  saveNote,
} from './notes'
import { loadSettings, saveSettings, type Settings } from './settings'
import { claimSingleInstance } from './single-instance'
import { initialWindow } from './window-bounds'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}

const appRoot = join(__dirname, '../..')
let mainWindow: BrowserWindow | undefined

async function serveApp(request: Request): Promise<Response> {
  const file = resolveAsset(join(appRoot, 'out/renderer'), request.url)
  const body = file && (await readFile(file).catch(() => null))
  if (!file || !body) return new Response(null, { status: 404 })
  return new Response(new Uint8Array(body), {
    headers: {
      'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

function guard(target: Session): void {
  applySessionPolicy(target, (contents) => contents === mainWindow?.webContents)
}

function titleBar() {
  return TITLE_BAR[nativeTheme.shouldUseDarkColors ? 'dark' : 'light']
}

function workAreas(): [Rectangle, ...Rectangle[]] {
  const primary = screen.getPrimaryDisplay()
  const others = screen.getAllDisplays().filter((display) => display.id !== primary.id)
  return [primary.workArea, ...others.map((display) => display.workArea)]
}

function createMainWindow(settings: Settings, save: () => void): BrowserWindow {
  const { bounds, minimum, maximized } = initialWindow(settings.window, workAreas())
  const window = new BrowserWindow({
    ...bounds,
    minWidth: minimum.width,
    minHeight: minimum.height,
    show: false,
    title: 'learn it',
    icon: join(appRoot, 'build/icon.ico'),
    titleBarStyle: 'hidden',
    titleBarOverlay: titleBar(),
    backgroundColor: titleBar().color,
    webPreferences: secureWebPreferences(join(appRoot, 'out/preload/index.js')),
  })

  window.once('ready-to-show', () => {
    if (maximized) window.maximize()
    window.show()
  })
  window.on('close', () => {
    settings.window = { bounds: window.getNormalBounds(), maximized: window.isMaximized() }
    save()
  })
  window.on('closed', () => (mainWindow = undefined))
  void window.loadURL(APP_URL)
  return window
}

function start(): void {
  const settingsFile = join(app.getPath('userData'), 'settings.json')
  const settings = loadSettings(settingsFile)
  const save = () => saveSettings(settingsFile, settings)

  nativeTheme.themeSource = settings.theme
  nativeTheme.on('updated', () => {
    mainWindow?.setTitleBarOverlay(titleBar())
    mainWindow?.setBackgroundColor(titleBar().color)
  })

  const fromApp = (event: IpcMainEvent | IpcMainInvokeEvent) => {
    if (!isAppUrl(event.senderFrame?.url ?? '')) throw new Error('IPC from unknown origin')
  }
  // O tipo dos argumentos é conferido aqui: a interface não é confiável.
  const text = (value: unknown): string => {
    if (typeof value !== 'string') throw new Error('Invalid argument')
    return value
  }
  const handle = (channel: string, run: (...args: unknown[]) => unknown) =>
    ipcMain.handle(channel, (event, ...args) => {
      fromApp(event)
      return run(...args)
    })
  const handleSync = (channel: string, run: (...args: unknown[]) => unknown) =>
    ipcMain.on(channel, (event, ...args) => {
      let result: Result<unknown>
      try {
        fromApp(event)
        result = { ok: true, value: run(...args) }
      } catch (error) {
        result = { ok: false, error: (error as Error).message }
      }
      event.returnValue = result
    })

  handle('theme:get', () => settings.theme)
  handle('theme:set', (theme) => {
    if (!isTheme(theme)) throw new Error('Invalid theme')
    settings.theme = theme
    nativeTheme.themeSource = theme
    save()
  })

  // A pasta só vem do seletor do Windows ou da sugestão, nunca de um caminho enviado pela interface.
  const suggested = () => join(app.getPath('documents'), 'learn it')
  let chosen: string | undefined
  handle('folder:get', () => ({ folder: settings.folder, suggested: suggested() }))
  handle('folder:choose', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, { properties: ['openDirectory', 'createDirectory'] })
    if (result.canceled) return undefined
    return (chosen = result.filePaths[0])
  })
  handle('folder:confirm', () => {
    const folder = chosen ?? suggested()
    // Só aqui a pasta é criada: uma raiz que sumiu depois nunca é recriada.
    mkdirSync(folder, { recursive: true })
    settings.folder = folder
    save()
    return folder
  })

  const root = () => {
    if (!settings.folder) throw new Error('No notes folder')
    return settings.folder
  }
  handle('subjects:list', () => listSubjects(root()))
  handle('subjects:create', (name) => createSubject(root(), text(name)))
  handle('notes:list', (subject) => listNotes(root(), text(subject)))
  handle('notes:create', (subject) => createNote(root(), text(subject)))
  handle('notes:read', (subject, file) => readNote(root(), text(subject), text(file)))
  handleSync('notes:save', (subject, file, body) => saveNote(root(), text(subject), text(file), text(body)))
  handleSync('notes:rename', (subject, file, title) => renameNote(root(), text(subject), text(file), text(title)))

  handleSync('notes:move', (subject, file, target) => moveNote(root(), text(subject), text(file), text(target)))
  handleSync('notes:discard', (subject, file) => discardNote(root(), text(subject), text(file)))
  handleSync('subjects:rename', (subject, name) => renameSubject(root(), text(subject), text(name)))
  const trash = (path: string) => shell.trashItem(path)
  handle('notes:delete', (subject, file) => deleteNote(root(), text(subject), text(file), trash))
  handle('subjects:delete', (subject) => deleteSubject(root(), text(subject), trash))

  guard(session.defaultSession)
  protocol.handle(APP_SCHEME, serveApp)
  mainWindow = createMainWindow(settings, save)
}

if (claimSingleInstance(app, () => mainWindow)) {
  app.enableSandbox()
  app.setAppUserModelId('io.github.paulo-valleriote.learnit')
  protocol.registerSchemesAsPrivileged([{ scheme: APP_SCHEME, privileges: { standard: true, secure: true } }])

  // Valem para toda janela e sessão criada depois, não só a principal.
  app.on('web-contents-created', (_, contents) => lockContents(contents))
  app.on('session-created', guard)
  app.on('window-all-closed', () => app.quit())

  Menu.setApplicationMenu(null)
  void app.whenReady().then(start)
}
