import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeTheme,
  protocol,
  screen,
  session,
  type IpcMainInvokeEvent,
  type Rectangle,
  type Session,
} from 'electron'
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

const root = join(__dirname, '../..')
let mainWindow: BrowserWindow | undefined

async function serveApp(request: Request): Promise<Response> {
  const file = resolveAsset(join(root, 'out/renderer'), request.url)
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
    icon: join(root, 'build/icon.ico'),
    titleBarStyle: 'hidden',
    titleBarOverlay: titleBar(),
    backgroundColor: titleBar().color,
    webPreferences: secureWebPreferences(join(root, 'out/preload/index.js')),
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

  const fromApp = (event: IpcMainInvokeEvent) => {
    if (!isAppUrl(event.senderFrame?.url ?? '')) throw new Error('IPC de origem desconhecida')
  }
  ipcMain.handle('theme:get', (event) => {
    fromApp(event)
    return settings.theme
  })
  ipcMain.handle('theme:set', (event, theme: unknown) => {
    fromApp(event)
    if (!isTheme(theme)) throw new Error('Tema inválido')
    settings.theme = theme
    nativeTheme.themeSource = theme
    save()
  })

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
