import { contextBridge, ipcRenderer } from 'electron'
import type { Api, ClaudeState, DictationInterrupt, ModelState, OrganizeOutcome, OrganizeRun, OrganizeState, SlidesOutcome, UpdateState } from '../shared/api'

const api: Api = {
  getTheme: () => ipcRenderer.invoke('theme:get'),
  setTheme: (theme) => ipcRenderer.invoke('theme:set', theme),
  getFolder: () => ipcRenderer.invoke('folder:get'),
  chooseFolder: () => ipcRenderer.invoke('folder:choose'),
  confirmFolder: () => ipcRenderer.invoke('folder:confirm'),
  listSubjects: () => ipcRenderer.invoke('subjects:list'),
  createSubject: (name) => ipcRenderer.invoke('subjects:create', name),
  listNotes: (subject) => ipcRenderer.invoke('notes:list', subject),
  createNote: (subject) => ipcRenderer.invoke('notes:create', subject),
  readNote: (subject, file) => ipcRenderer.invoke('notes:read', subject, file),
  saveNote: (subject, file, body, seen) => ipcRenderer.sendSync('notes:save', subject, file, body, seen),
  renameNote: (subject, file, title) => ipcRenderer.sendSync('notes:rename', subject, file, title),
  moveNote: (subject, file, target) => ipcRenderer.sendSync('notes:move', subject, file, target),
  discardNote: (subject, file) => ipcRenderer.sendSync('notes:discard', subject, file),
  renameSubject: (subject, name) => ipcRenderer.sendSync('subjects:rename', subject, name),
  deleteNote: (subject, file) => ipcRenderer.invoke('notes:delete', subject, file),
  deleteSubject: (subject) => ipcRenderer.invoke('subjects:delete', subject),
  conflictNote: (subject, title, created, body) =>
    ipcRenderer.invoke('notes:conflict', subject, title, created, body),
  revealNote: (subject, file) => ipcRenderer.invoke('notes:reveal', subject, file),
  copyText: (text) => ipcRenderer.invoke('text:copy', text),
  openLink: (url) => ipcRenderer.invoke('link:open', url),
  onFolderChange: (listener) => {
    const on = (_: unknown, missing: boolean) => listener(missing)
    ipcRenderer.on('folder:changed', on)
    return () => void ipcRenderer.off('folder:changed', on)
  },
  onClosing: (listener) => {
    const on = () => listener()
    ipcRenderer.on('window:closing', on)
    return () => void ipcRenderer.off('window:closing', on)
  },
  closeWindow: () => ipcRenderer.invoke('window:close'),
  openLogsFolder: () => ipcRenderer.invoke('logs:open'),
  getModel: () => ipcRenderer.invoke('model:get'),
  startModel: () => ipcRenderer.invoke('model:start'),
  cancelModel: () => ipcRenderer.invoke('model:cancel'),
  onModelChange: (listener) => {
    const on = (_: unknown, state: ModelState) => listener(state)
    ipcRenderer.on('model:changed', on)
    return () => void ipcRenderer.off('model:changed', on)
  },
  getMicrophone: () => ipcRenderer.invoke('mic:get'),
  setMicrophone: (id) => ipcRenderer.invoke('mic:set', id),
  getMicGain: () => ipcRenderer.invoke('mic:gain:get'),
  setMicGain: (gain) => ipcRenderer.invoke('mic:gain:set', gain),
  ensureEngine: () => ipcRenderer.invoke('engine:ensure'),
  transcribe: (wav) => ipcRenderer.invoke('engine:transcribe', wav),
  getClaude: () => ipcRenderer.invoke('claude:get'),
  checkClaude: () => ipcRenderer.invoke('claude:check'),
  onClaudeChange: (listener) => {
    const on = (_: unknown, state: ClaudeState) => listener(state)
    ipcRenderer.on('claude:changed', on)
    return () => void ipcRenderer.off('claude:changed', on)
  },
  getOrganized: (subject) => ipcRenderer.invoke('organize:get', subject),
  consentOrganize: () => ipcRenderer.invoke('organize:consent'),
  organize: (subject) => ipcRenderer.invoke('organize:run', subject) as Promise<OrganizeOutcome>,
  cancelOrganize: () => ipcRenderer.invoke('organize:cancel'),
  saveOrganized: () => ipcRenderer.invoke('organize:save'),
  getSlides: (subject) => ipcRenderer.invoke('slides:get', subject),
  generateSlides: (subject) => ipcRenderer.invoke('slides:run', subject) as Promise<SlidesOutcome>,
  saveSlides: () => ipcRenderer.invoke('slides:save'),
  slidePages: (subject) => ipcRenderer.invoke('slides:pages', subject),
  exportSlides: (subject) => ipcRenderer.invoke('slides:export', subject),
  getOrganizeRun: () => ipcRenderer.invoke('organize:get-run'),
  onOrganizeRun: (listener) => {
    const on = (_: unknown, run: OrganizeRun | undefined) => listener(run)
    ipcRenderer.on('organize:changed', on)
    return () => void ipcRenderer.off('organize:changed', on)
  },
  getUpdates: () => ipcRenderer.invoke('update:get'),
  setUpdates: (enabled) => ipcRenderer.invoke('update:set', enabled),
  checkUpdates: () => ipcRenderer.invoke('update:check'),
  onUpdatesChange: (listener) => {
    const on = (_: unknown, state: UpdateState) => listener(state)
    ipcRenderer.on('update:changed', on)
    return () => void ipcRenderer.off('update:changed', on)
  },
  onDictationInterrupt: (listener) => {
    const on = (_: unknown, reason: DictationInterrupt) => listener(reason)
    ipcRenderer.on('dictation:interrupt', on)
    return () => void ipcRenderer.off('dictation:interrupt', on)
  },
}

contextBridge.exposeInMainWorld('learnit', api)
