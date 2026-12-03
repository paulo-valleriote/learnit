import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { isTheme, type Theme } from '../shared/theme'
import type { SavedWindow } from './window-bounds'

export interface Settings {
  theme: Theme
  /** Pasta raiz das Notas; ausente até o primeiro uso. */
  folder?: string
  window?: SavedWindow
  /** Id do microfone escolhido nas Configurações; ausente = padrão do Windows. */
  microphone?: string
  /** Aviso de privacidade de Organizar confirmado (uma vez, antes da primeira geração). */
  organizeConsent?: boolean
}

const DEFAULTS: Settings = { theme: 'system' }

function isSavedWindow(value: unknown): value is SavedWindow {
  const { bounds, maximized } = (value ?? {}) as Partial<SavedWindow>
  return (
    typeof maximized === 'boolean' &&
    [bounds?.x, bounds?.y, bounds?.width, bounds?.height].every(Number.isFinite)
  )
}

function parse(content: string): Settings | null {
  try {
    const value = JSON.parse(content) as Partial<Settings> | null
    if (!value || !isTheme(value.theme)) return null
    if (value.folder !== undefined && typeof value.folder !== 'string') return null
    if (value.window !== undefined && !isSavedWindow(value.window)) return null
    if (value.microphone !== undefined && typeof value.microphone !== 'string') return null
    if (value.organizeConsent !== undefined && typeof value.organizeConsent !== 'boolean') return null
    return value as Settings
  } catch {
    return null
  }
}

export function loadSettings(file: string): Settings {
  let content: string
  try {
    content = readFileSync(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { ...DEFAULTS }
    throw error
  }
  const settings = parse(content)
  if (settings) return settings
  renameSync(file, `${file}.corrupt-${Date.now()}`)
  return { ...DEFAULTS }
}

export function saveSettings(file: string, settings: Settings): void {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(`${file}.tmp`, JSON.stringify(settings, null, 2))
  renameSync(`${file}.tmp`, file)
}
