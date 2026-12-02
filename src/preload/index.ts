import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/api'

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
  saveNote: (subject, file, body) => ipcRenderer.sendSync('notes:save', subject, file, body),
  renameNote: (subject, file, title) => ipcRenderer.sendSync('notes:rename', subject, file, title),
}

contextBridge.exposeInMainWorld('learnit', api)
