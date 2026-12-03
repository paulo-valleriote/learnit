import { useEffect, useRef, useState } from 'react'
import { isTheme, THEMES, type Theme } from '../shared/theme'
import type { ModelState } from '../shared/api'
import { message } from './message'
import { listMicrophones } from './dictation/capture'
import { percent, useModel } from './useModel'
import { ClaudeStatus } from './ClaudeStatus'

const LABELS: Record<Theme, string> = { system: 'System', light: 'Light', dark: 'Dark' }

interface Props {
  folder: string
  onChangeFolder: () => Promise<void>
  onModel: () => void
}

const modelLabel = (state: ModelState) => {
  if (state.status === 'ready') return 'Ready'
  if (state.status === 'downloading') return `Downloading, ${percent(state)}%`
  if (state.status === 'partial') return `Partly downloaded, ${percent(state)}%`
  return 'Not downloaded'
}

export function Settings({ folder, onChangeFolder, onModel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [theme, setTheme] = useState<Theme>('system')
  const [error, setError] = useState('')
  const [logsError, setLogsError] = useState('')
  const model = useModel()
  const [microphones, setMicrophones] = useState<{ id: string; label: string }[]>([])
  const [microphone, setMicrophone] = useState('')

  useEffect(() => {
    void window.learnit.getTheme().then(setTheme)
    void window.learnit.getMicrophone().then((id) => setMicrophone(id ?? ''))
  }, [])

  // Lista ao abrir: o Windows pode ter trocado os microfones desde a última vez.
  const open = () => {
    setError('')
    void listMicrophones().then(setMicrophones, () => setMicrophones([]))
    dialog.current?.showModal()
  }

  const chooseMicrophone = (id: string) => {
    setMicrophone(id)
    void window.learnit.setMicrophone(id || undefined).catch((reason) => setError(message(reason)))
  }

  const choose = (value: string) => {
    if (!isTheme(value)) return
    setTheme(value)
    void window.learnit.setTheme(value)
  }

  return (
    <>
      <button
        className="settings-button"
        onClick={open}
      >
        <span className="icon icon-settings" aria-hidden="true" />
        Settings
      </button>
      <dialog ref={dialog} aria-labelledby="settings-title">
        <h1 id="settings-title">Settings</h1>
        <label>
          Appearance
          <select value={theme} onChange={(event) => choose(event.target.value)}>
            {THEMES.map((value) => (
              <option key={value} value={value}>
                {LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <section className="dictation" aria-labelledby="dictation-title">
          <h2 id="dictation-title">Dictation</h2>
          <label>
            Microphone
            <select value={microphone} onChange={(event) => chooseMicrophone(event.target.value)}>
              <option value="">Windows default</option>
              {microphones.map((device) => (
                <option key={device.id} value={device.id}>
                  {device.label}
                </option>
              ))}
            </select>
          </label>
          <p>Shortcut: Ctrl+D, with learn it in focus.</p>
        </section>
        <section className="folder" aria-labelledby="folder-title">
          <h2 id="folder-title">Notes folder</h2>
          <code>{folder}</code>
          <p>Changing it doesn't move or copy any notes.</p>
          <button onClick={() => void onChangeFolder().catch((reason) => setError(message(reason)))}>
            Choose another folder
          </button>
          {error && <p role="alert">{error}</p>}
        </section>
        <section className="model" aria-labelledby="model-title-settings">
          <h2 id="model-title-settings">Transcription model</h2>
          <p>{model ? `${modelLabel(model)} (medium, about 514 MB)` : 'Checking…'}</p>
          {model && model.status !== 'ready' && model.status !== 'downloading' && (
            <button onClick={() => { dialog.current?.close(); onModel() }}>
              {model.status === 'partial' ? 'Resume download' : 'Download'}
            </button>
          )}
        </section>
        <section className="claude-section" aria-labelledby="claude-title">
          <h2 id="claude-title">Claude Code</h2>
          <ClaudeStatus />
        </section>
        <section className="privacy" aria-labelledby="privacy-title">
          <h2 id="privacy-title">Privacy</h2>
          <p>
            Your notes stay in the folder above. learn it has no account and sends nothing anywhere. Its diagnostic
            log stays on this computer and never contains note text, titles or paths.
          </p>
        </section>
        <section className="logs">
          <button
            onClick={() => {
              setLogsError('')
              void window.learnit.openLogsFolder().catch((reason) => setLogsError(message(reason)))
            }}
          >
            Open logs folder
          </button>
          {logsError && <p role="alert">{logsError}</p>}
        </section>
        <form method="dialog">
          <button>Close</button>
        </form>
      </dialog>
    </>
  )
}
