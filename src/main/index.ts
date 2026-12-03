import { mkdirSync, watch, type FSWatcher } from 'node:fs'
import { readFile } from 'node:fs/promises'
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
} from './notes'
import { openWebLink } from './links'
import { createModelManager, MODEL } from './model'
import { createEngine, type Engine } from './engine'
import { engineCommand } from './engine-command'
import { loadSettings, saveSettings, type Settings } from './settings'
import { claimSingleInstance } from './single-instance'
import { createLog, errorCode } from './log'
import { initialWindow } from './window-bounds'
import { createClaudeChecker } from './claude'
import { claudeProgram } from './claude-command'
import { billedByApi, checkOrganized, chronological, hashNote, ORGANIZE_MODEL, organizeInput, parseOrganized, renderOrganized } from './organize'
import { startJob } from './organize-job'
import { runOrganize } from './organize-call'
import { readOrganized, writeOrganized } from './organized-file'
import type { OrganizeOutcome, OrganizeState } from '../shared/api'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}

const appRoot = join(__dirname, '../..')
let mainWindow: BrowserWindow | undefined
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
  // Organizar (spec, seção 8): uma geração por vez; o arquivo só é trocado quando a nova está pronta.
  // Uma geração por vez; o Assunto dela acompanha renomeação e exclusão feitas pelo app.
  let job: ReturnType<typeof startJob> | undefined
  handle('organize:get', (subject): OrganizeState => ({
    notes: listNotes(root(), text(subject)).length,
    billedByKey: billedByApi(process.env),
    consented: settings.organizeConsent === true,
    doc: readOrganized(root(), text(subject)),
  }))
  handle('organize:consent', () => {
    settings.organizeConsent = true
    save()
  })
  handle('organize:run', async (subject): Promise<OrganizeOutcome> => {
    const name = text(subject)
    if (job) throw new Error('Already organizing')
    if (settings.organizeConsent !== true) throw new Error('Confirm the privacy notice first.')
    if ((await claude.get()).status !== 'ready') throw new Error('Claude Code is not ready.')
    // Da mais antiga para a mais nova; Nota ilegível bloqueia, porque não pode ficar de fora em silêncio.
    const infos = chronological(listNotes(root(), name))
    if (infos.length === 0) throw new Error('This subject has no notes yet.')
    const blocked = infos.find((note) => note.unreadable)
    if (blocked) throw new Error(`Not organized: "${blocked.title}" cannot be read (${blocked.unreadable}).`)

    job = startJob(name)
    try {
      const notes = infos.map((note, index) => ({ n: index + 1, title: note.title, created: note.created, body: readNote(root(), name, note.file) }))
      const sources = notes.map((note, index) => ({ n: index + 1, file: infos[index]!.file, hash: hashNote(note.body) }))
      const call = await runOrganize({ program, env: process.env, input: organizeInput(name, notes) })
      const checked = checkOrganized(call.value, notes.length)
      if (!checked.ok && checked.refusal) throw new Error(`Not organized: ${checked.refusal}`)
      if (!checked.ok) throw new Error(`Claude Code returned an invalid result (${checked.reason}).`)
      // Renomeado pelo app: o resultado vai para o nome novo; excluído: nada é gravado.
      const target = job.subject()
      if (!target) throw new Error('The subject was deleted while organizing. Nothing was saved.')
      const content = renderOrganized({
        generated: new Date().toISOString(),
        model: ORGANIZE_MODEL,
        sources,
        result: checked.value,
      })
      writeOrganized(root(), target, content)
      return { doc: parseOrganized(content), seconds: call.seconds, ...call.usage }
    } finally {
      job = undefined
    }
  })
  handle('mic:get', () => settings.microphone)
  handle('mic:set', (id) => {
    if (id !== undefined && (typeof id !== 'string' || id.length > 512)) throw new Error('Invalid microphone')
    settings.microphone = id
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
    const renamed = renameSubject(root(), text(subject), text(name))
    job?.renamed(text(subject), renamed)
    return renamed
  })
  const trash = (path: string) => shell.trashItem(path)
  handle('notes:delete', (subject, file) => deleteNote(root(), text(subject), text(file), trash))
  handle('subjects:delete', async (subject) => {
    await deleteSubject(root(), text(subject), trash)
    job?.removed(text(subject))
  })

  guard(session.defaultSession)
  protocol.handle(APP_SCHEME, serveApp)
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

  Menu.setApplicationMenu(null)
  void app.whenReady().then(start)
}
