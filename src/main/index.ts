import { existsSync, mkdirSync, readFileSync, rmSync, watch, type FSWatcher } from 'node:fs'
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { extname, join } from 'node:path'
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  powerMonitor,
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
  folderExists,
  listNotes,
  listSubjects,
  moveNote,
  notePath,
  readNote,
  renameNote,
  renameSubject,
  saveConflict,
  saveNote,
  subjectPath,
} from './notes'
import { openWebLink } from './links'
import { available, checkForUpdate, checkNow, manualResult, scheduleChecks, updateSource, type UpdateCheck } from './update-check'
import { createModelManager, MODEL } from './model'
import { createEngine, type Engine } from './engine'
import { engineCommand } from './engine-command'
import { licensesFile } from './licenses'
import { loadSettings, saveSettings, type Settings } from './settings'
import { isMicGain, MIC_GAIN_DEFAULT } from '../shared/mic'
import { claimSingleInstance } from './single-instance'
import { createLog, errorCode, type LogFields } from './log'
import { initialWindow } from './window-bounds'
import { createClaudeChecker } from './claude'
import { claudeProgram } from './claude-command'
import { createGenerations } from './generation'
import { sweepStaged } from './generated-file'
import { ORGANIZED_ENTRY } from './organized-file'
import { readSlides, SLIDES_ENTRY } from './slides-file'
import { exportSlidesPdf, slidePages } from './slides-pdf'
import { renderPdf } from './slides-pdf-window'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}

const appRoot = join(__dirname, '../..')
declare const __E2E__: boolean
// Lixeira: no build de teste, `LEARNIT_TRASH_FAIL_FLAG` (arquivo) faz a Lixeira falhar enquanto ele existir.
const trash = (path: string): Promise<void> => {
  const flag = process.env.LEARNIT_TRASH_FAIL_FLAG
  if (typeof __E2E__ !== 'undefined' && __E2E__ && flag && existsSync(flag)) return Promise.reject(new Error('Recycle Bin unavailable (test)'))
  return shell.trashItem(path)
}
// Diálogo de salvar o PDF; no build de teste, `LEARNIT_SAVE_PDF_FILE` (arquivo com o caminho, ou vazio para desistir).
async function choosePdf(subject: string): Promise<string | undefined> {
  const file = process.env.LEARNIT_SAVE_PDF_FILE
  if (typeof __E2E__ !== 'undefined' && __E2E__ && file) {
    return existsSync(file) ? readFileSync(file, 'utf8').trim() || undefined : undefined
  }
  const result = await dialog.showSaveDialog(mainWindow!, {
    defaultPath: join(app.getPath('documents'), `${subject}.pdf`),
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  })
  return result.canceled || !result.filePath ? undefined : result.filePath
}
let mainWindow: BrowserWindow | undefined
// PDF em andamento: pasta temporária e parcial, para o fechamento do app não deixar nada para trás.
let pdfJob: { dir: string; partial: string } | undefined
let pdfBusy = false
// Fechar pede confirmação na interface; depois dela, a janela fecha de verdade.
let closing = false
let watcher: FSWatcher | undefined
let poll: NodeJS.Timeout | undefined
// Criado ao iniciar, quando o caminho de dados já existe.
let log: ReturnType<typeof createLog>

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
  window.on('close', (event) => {
    settings.window = { bounds: window.getNormalBounds(), maximized: window.isMaximized() }
    save()
    if (closing) return
    event.preventDefault()
    window.webContents.send('window:closing')
  })
  window.on('closed', () => (mainWindow = undefined))
  // Renderer caído: não há como salvar o que estava na tela; a janela fecha em vez de ficar presa.
  window.webContents.on('render-process-gone', (_, details) => {
    log.write('render-gone', { reason: details.reason, exitCode: details.exitCode })
    window.destroy()
  })
  // Renderer travado não responde ao pedido de fechar: a pessoa escolhe esperar ou fechar.
  let asking = false
  window.on('unresponsive', () => {
    log.write('unresponsive')
    if (asking) return
    asking = true
    void dialog
      .showMessageBox(window, {
        type: 'warning',
        message: "learn it isn't responding.",
        buttons: ['Wait', 'Close'],
        defaultId: 0,
        cancelId: 0,
      })
      .then(({ response }) => {
        asking = false
        if (response === 1) window.destroy()
      })
  })
  // Desligar ou sair do Windows não espera a pergunta da interface.
  window.on('session-end', () => (closing = true))
  void window.loadURL(APP_URL)
  return window
}

/**
 * Avisa a interface quando a pasta muda ou some; o watcher recursivo cobre Assuntos e Notas.
 * Começa avisando, para que a interface releia a pasta ao (re)abri-la.
 */
function watchFolder(folder: string): void {
  watcher?.close()
  clearInterval(poll)
  let missing = false
  let timer: NodeJS.Timeout | undefined
  const notify = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      missing = !folderExists(folder)
      mainWindow?.webContents.send('folder:changed', missing)
    }, 150)
  }
  try {
    watcher = watch(folder, { recursive: true }, notify)
    watcher.on('error', notify)
  } catch {
    // Pasta sumida: o aviso abaixo diz à interface.
  }
  // Pasta apagada nem sempre gera evento no Windows: confere a cada 2 s e avisa só quando muda.
  poll = setInterval(() => {
    if (!folderExists(folder) !== missing) notify()
  }, 2000)
  notify()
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

  log = createLog({ dir: app.getPath('logs') })
  log.write('app-start', {
    app: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
  })
  // Monitor: registra sem suprimir o comportamento padrão, que fecha o processo principal.
  process.on('uncaughtExceptionMonitor', (error) => log.write('uncaught', { code: errorCode(error) }))
  process.on('unhandledRejection', (reason) => log.write('unhandled', { code: errorCode(reason) }))

  const fromApp = (event: IpcMainEvent | IpcMainInvokeEvent) => {
    if (!isAppUrl(event.senderFrame?.url ?? '')) throw new Error('IPC from unknown origin')
  }
  // O tipo dos argumentos é conferido aqui: a interface não é confiável.
  const text = (value: unknown): string => {
    if (typeof value !== 'string') throw new Error('Invalid argument')
    return value
  }
  const handle = (channel: string, run: (...args: unknown[]) => unknown) =>
    ipcMain.handle(channel, async (event, ...args) => {
      fromApp(event)
      try {
        return await run(...args)
      } catch (error) {
        log.write('ipc-failed', { code: errorCode(error) })
        throw error
      }
    })
  const handleSync = (channel: string, run: (...args: unknown[]) => unknown) =>
    ipcMain.on(channel, (event, ...args) => {
      let result: Result<unknown>
      try {
        fromApp(event)
        result = { ok: true, value: run(...args) }
      } catch (error) {
        log.write('ipc-failed', { code: errorCode(error) })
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
  handle('folder:get', () => {
    // Ao pedir de novo (Try again), o watcher volta a valer se a pasta reapareceu.
    if (settings.folder) watchFolder(settings.folder)
    return { folder: settings.folder, suggested: suggested(), missing: settings.folder !== undefined && !folderExists(settings.folder) }
  })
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
    watchFolder(folder)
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
  handle('notes:conflict', (subject, title, created, body) =>
    saveConflict(root(), text(subject), text(title), text(created), text(body)),
  )
  handle('notes:reveal', (subject, file) => shell.showItemInFolder(notePath(root(), text(subject), text(file))))
  handle('text:copy', (value) => clipboard.writeText(text(value)))
  handle('link:open', (url) => openWebLink(url, (link) => shell.openExternal(link)))
  // A pasta é sempre a do app; a interface não escolhe caminho.
  handle('logs:open', async () => {
    mkdirSync(app.getPath('logs'), { recursive: true })
    const error = await shell.openPath(app.getPath('logs'))
    if (error) throw new Error(error)
  })
  // Modelo de transcrição: baixado só quando a pessoa confirma; o andamento vai por `model:changed`.
  const models = createModelManager({
    dir: join(app.getPath('userData'), 'models'),
    model: MODEL,
    emit: (state) => mainWindow?.webContents.send('model:changed', state),
    log: (event, fields) => log.write(event, fields),
  })
  // Aviso de versão nova (spec, seção 13): 1 vez por dia, ao abrir ou com o app aberto; falha em silêncio.
  const enabled = () => settings.checkUpdates !== false
  const updates = () => ({ enabled: enabled(), notice: available(enabled(), settings.updateCheck, app.getVersion()) })
  const notifyUpdates = () => mainWindow?.webContents.send('update:changed', updates())
  handle('update:get', () => updates())
  handle('update:set', (value) => {
    if (typeof value !== 'boolean') throw new Error('Invalid setting')
    settings.checkUpdates = value
    save()
    notifyUpdates()
  })
  const request = () => ({
    last: settings.updateCheck,
    now: Date.now(),
    fetcher: fetch,
    source: updateSource(),
    log: (event: string, fields?: LogFields) => log.write(event, fields),
  })
  const keep = (check: UpdateCheck) => {
    settings.updateCheck = check
    save()
    notifyUpdates()
  }
  const checkUpdates = async () => {
    const next = await checkForUpdate({ enabled: enabled(), ...request() })
    if (next) keep(next)
  }
  scheduleChecks(checkUpdates, (error) => log.write('update-check-failed', { code: errorCode(error) }))
  handle('update:check', async () => {
    const result = await checkNow(request())
    keep(result.check)
    return manualResult(result, app.getVersion())
  })
  handle('model:get', () => models.get())
  handle('model:start', () => models.start())
  handle('model:cancel', () => models.cancel())
  // Motor de transcrição: sobe no primeiro Ditado, com o modelo já baixado; a imagem nunca vai a disco.
  const engine: Engine = createEngine({
    ...engineCommand(appRoot, app.isPackaged, process.resourcesPath),
    model: join(app.getPath('userData'), 'models', MODEL.file),
    pidFile: join(app.getPath('userData'), 'engine.pid'),
    threads: Math.max(1, Math.min(8, availableParallelism())),
    log: (event, fields) => log.write(event, fields),
  })
  app.on('before-quit', () => engine.stop())
  const MAX_SEGMENT_BYTES = 2 * 1024 * 1024 // 20 s a 16 kHz, 16 bits, mais o cabeçalho
  handle('engine:ensure', async () => {
    if ((await models.get()).status !== 'ready') throw new Error('Model not ready')
    await engine.ensure()
  })
  handle('engine:transcribe', async (wav) => {
    if (!(wav instanceof Uint8Array) || wav.byteLength > MAX_SEGMENT_BYTES) throw new Error('Invalid segment')
    // O modelo pode ter sumido depois do primeiro Ditado; sem ele, o motor não sobe.
    if ((await models.get()).status !== 'ready') throw new Error('Model not ready')
    return engine.transcribe(wav)
  })
  // Claude Code: a busca roda na primeira leitura, não no início; a escrita não depende dela.
  const program = claudeProgram(appRoot)
  const claude = createClaudeChecker({
    env: process.env,
    program,
    log: (event, fields) => log.write(event, fields),
    emit: (state) => mainWindow?.webContents.send('claude:changed', state),
  })
  handle('claude:get', () => claude.get())
  handle('claude:check', async () => {
    await claude.check()
  })
  // Organizar e Slides (spec, seções 7 a 9): um ciclo de vida só, em generation.ts. Uma geração por vez no app.
  const generations = createGenerations({
    root,
    consented: () => settings.organizeConsent === true,
    claude: () => claude.get(),
    program,
    env: process.env,
    trash,
    log: (event, fields) => log.write(event, fields),
    emit: (run) => mainWindow?.webContents.send('organize:changed', run),
  })
  const busyCommitting = () => {
    if (generations.busy()) throw new Error('Wait: the generated version is being saved.')
  }
  handle('organize:get', (subject) => generations.state('organize', text(subject)))
  handle('organize:consent', () => {
    settings.organizeConsent = true
    save()
  })
  handle('organize:get-run', () => generations.current())
  handle('organize:run', (subject) => generations.run('organize', text(subject)))
  // Cancelar vale para a geração em andamento, Versão organizada ou Slides.
  handle('organize:cancel', () => generations.cancel())
  // Fechar o app (ou a janela cair) mata a geração: nada fica rodando sem janela.
  app.on('before-quit', () => generations.stopForQuit())
  handle('organize:save', () => generations.save())
  handle('slides:get', (subject) => generations.state('slides', text(subject)))
  handle('slides:run', (subject) => generations.run('slides', text(subject)))
  handle('slides:save', () => generations.save())
  // Apresentação e PDF saem do que está no disco, já conferido; a interface não envia páginas.
  const slidesOf = (subject: string) => {
    const doc = readSlides(root(), subject)
    if (!doc || doc.broken) throw new Error('No slides')
    return doc
  }
  handle('slides:pages', (subject) => slidePages(slidesOf(text(subject))))
  // Um PDF por vez: sem segundo diálogo de salvar enquanto o primeiro não termina.
  handle('slides:export', async (subject) => {
    if (pdfBusy) throw new Error('Wait: a PDF is already being saved.')
    pdfBusy = true
    try {
      const name = text(subject)
      const { pages } = slidePages(slidesOf(name))
      return await exportSlidesPdf(pages, {
        choose: () => choosePdf(name),
        tempDir: () => mkdtemp(join(app.getPath('temp'), 'learnit-pdf-')),
        render: renderPdf,
        write: (path, data) => writeFile(path, data, { flag: 'wx' }),
        rename: (from, to) => rename(from, to),
        remove: (path) => rm(path, { recursive: true, force: true }),
        track: (job) => (pdfJob = job),
      })
    } finally {
      pdfBusy = false
    }
  })
  // Fechar o app no meio da exportação: parcial e pasta temporária saem agora, de forma síncrona.
  app.on('before-quit', () => {
    if (!pdfJob) return
    for (const path of [pdfJob.partial, pdfJob.dir]) {
      try {
        rmSync(path, { recursive: true, force: true })
      } catch {
        // Sem como apagar agora; a pasta temporária do sistema fica para a limpeza dele.
      }
    }
  })
  handle('mic:get', () => settings.microphone)
  handle('mic:set', (id) => {
    if (id !== undefined && (typeof id !== 'string' || id.length > 512)) throw new Error('Invalid microphone')
    settings.microphone = id
    save()
  })
  handle('mic:gain:get', () => settings.micGain ?? MIC_GAIN_DEFAULT)
  handle('mic:gain:set', (gain) => {
    if (!isMicGain(gain)) throw new Error('Invalid microphone gain')
    settings.micGain = gain
    save()
  })
  // Suspender ou bloquear o Windows para o Ditado; a interface cuida do que estava gravando.
  powerMonitor.on('suspend', () => mainWindow?.webContents.send('dictation:interrupt', 'suspend'))
  powerMonitor.on('lock-screen', () => mainWindow?.webContents.send('dictation:interrupt', 'lock'))
  handle('window:close', () => {
    closing = true
    mainWindow?.close()
  })
  handleSync('notes:save', (subject, file, body, seen) =>
    saveNote(root(), text(subject), text(file), text(body), text(seen)),
  )
  handleSync('notes:rename', (subject, file, title) => renameNote(root(), text(subject), text(file), text(title)))

  handleSync('notes:move', (subject, file, target) => moveNote(root(), text(subject), text(file), text(target)))
  handleSync('notes:discard', (subject, file) => discardNote(root(), text(subject), text(file)))
  handleSync('subjects:rename', (subject, name) => {
    busyCommitting()
    const from = text(subject)
    const renamed = renameSubject(root(), from, text(name))
    generations.renamed(from, renamed)
    return renamed
  })
  handle('notes:delete', (subject, file) => deleteNote(root(), text(subject), text(file), trash))
  handle('subjects:delete', async (subject) => {
    busyCommitting()
    const name = text(subject)
    await deleteSubject(root(), name, trash)
    generations.removed(name)
  })

  guard(session.defaultSession)
  protocol.handle(APP_SCHEME, serveApp)
  if (settings.folder) sweepStaged(settings.folder, [ORGANIZED_ENTRY, SLIDES_ENTRY])
  if (settings.folder) watchFolder(settings.folder)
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

  // Só o menu Help: sem o papel Edit, os atalhos do editor (Ctrl+Z, Ctrl+D) seguem com a janela.
  // O menu View só existe pelos atalhos de zoom (Ctrl++, Ctrl+-, Ctrl+0); `Ctrl+=` é a mesma tecla sem Shift.
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'View',
        submenu: [
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomIn', accelerator: 'CommandOrControl+=', visible: false },
          { role: 'zoomOut' },
        ],
      },
      {
        label: 'Help',
        submenu: [
          {
            label: 'Licenses',
            click: () => void shell.openPath(licensesFile(app.isPackaged, process.resourcesPath, appRoot)),
          },
        ],
      },
    ]),
  )
  void app.whenReady().then(start)
}
