import { useEffect, useRef, useState } from 'react'
import { isTheme, THEMES, type Theme } from '../shared/theme'
import type { ManualCheck, ModelState, UpdateState } from '../shared/api'
import { message } from './message'
import { listMicrophones } from './dictation/capture'
import { MicTest } from './MicTest'
import { percent, useModel } from './useModel'
import { ClaudeStatus, LABEL } from './ClaudeStatus'
import { useClaude } from './useClaude'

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
  const [micError, setMicError] = useState('')
  const [shown, setShown] = useState(false)
  const [logsError, setLogsError] = useState('')
  const model = useModel()
  const claude = useClaude()
  const claudeSection = useRef<HTMLElement>(null)
  // No rodapé o Claude Code só aparece com problema; conectado, o estado fica nas Configurações.
  const claudeProblem = claude.state
    ? claude.state.status !== 'ready' && LABEL[claude.state.status]
    : claude.error && LABEL.broken
  const [microphones, setMicrophones] = useState<{ id: string; label: string }[]>([])
  const [microphone, setMicrophone] = useState('')
  const [updates, setUpdates] = useState<UpdateState>()
  const [checking, setChecking] = useState(false)
  const [checked, setChecked] = useState<ManualCheck>()

  useEffect(() => {
    void window.learnit.getTheme().then(setTheme)
    void window.learnit.getMicrophone().then((id) => setMicrophone(id ?? ''))
    void window.learnit.getUpdates().then(setUpdates, () => undefined)
  }, [])

  // Lista ao abrir: o Windows pode ter trocado os microfones desde a última vez.
  const open = () => {
    setError('')
    setMicError('')
    setShown(true)
    setChecked(undefined)
    void listMicrophones().then(setMicrophones, () => setMicrophones([]))
    dialog.current?.showModal()
  }

  const chooseMicrophone = (id: string) => {
    setMicrophone(id)
    void window.learnit.setMicrophone(id || undefined).catch((reason) => setError(message(reason)))
  }

  const checkForUpdates = async () => {
    setChecking(true)
    setChecked(undefined)
    setChecked(await window.learnit.checkUpdates().catch((): ManualCheck => ({ status: 'failed' })))
    setChecking(false)
  }

  const choose = (value: string) => {
    if (!isTheme(value)) return
    setTheme(value)
    void window.learnit.setTheme(value)
  }

  return (
    <>
      {claudeProblem && (
        <button
          className="quiet claude-line"
          title="Open Claude Code settings"
          onClick={() => {
            open()
            claudeSection.current?.scrollIntoView()
          }}
        >
          {claudeProblem}
        </button>
      )}
      <button className="settings-button" onClick={open}>
        <span className="icon icon-settings" aria-hidden="true" />
        Settings
      </button>
      <dialog ref={dialog} className="settings" aria-labelledby="settings-title" onClose={() => setShown(false)}>
        <header className="settings-head">
          <h1 id="settings-title">Settings</h1>
        </header>
        <div className="settings-body">
          <section className="appearance">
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
          </section>
          <section className="dictation" aria-labelledby="dictation-title">
            <h2 id="dictation-title">Dictation</h2>
            <label className="field">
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
            <MicTest microphone={microphone} open={shown} onError={setMicError} />
            {micError && <p role="alert">{micError}</p>}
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
          <section ref={claudeSection} className="claude-section" aria-labelledby="claude-title">
            <h2 id="claude-title">Claude Code</h2>
            <ClaudeStatus />
          </section>
          <section className="updates" aria-labelledby="updates-title">
            <h2 id="updates-title">Updates</h2>
            <label className="check">
              <input
                type="checkbox"
                checked={updates?.enabled ?? true}
                disabled={updates === undefined}
                onChange={(event) => {
                  const enabled = event.target.checked
                  setUpdates((current) => current && { ...current, enabled, notice: enabled ? current.notice : undefined })
                  void window.learnit.setUpdates(enabled).catch((reason) => setError(message(reason)))
                }}
              />
              Check for new versions
            </label>
            <p>
              Once a day, learn it asks GitHub Releases for the list of published releases. The request has no account
              or personal data. It only shows a link; nothing is downloaded or installed.
            </p>
            <button disabled={checking} onClick={() => void checkForUpdates()}>
              Check for updates
            </button>
            <p role="status">
              {checking && 'Checking…'}
              {checked?.status === 'current' && "You're up to date."}
              {checked?.status === 'failed' && "Couldn't check for updates. Check your connection and try again."}
              {checked?.status === 'available' && (
                <a
                  href={checked.url}
                  onClick={(event) => {
                    event.preventDefault()
                    void window.learnit.openLink(checked.url)
                  }}
                >
                  Download learn it {checked.version}
                </a>
              )}
            </p>
          </section>
          <section className="privacy" aria-labelledby="privacy-title">
            <h2 id="privacy-title">Privacy</h2>
            <p>
              Your notes stay in the folder above. learn it has no account and no telemetry. Its only network request
              is the check for new versions, above. Its diagnostic log stays on this computer and never contains note
              text, titles or paths.
            </p>
          </section>
        </div>
        <footer className="settings-foot">
          {logsError && <p role="alert">{logsError}</p>}
          <button
            className="quiet"
            onClick={() => {
              setLogsError('')
              void window.learnit.openLogsFolder().catch((reason) => setLogsError(message(reason)))
            }}
          >
            Open logs folder
          </button>
          <form method="dialog">
            <button>Close</button>
          </form>
        </footer>
      </dialog>
    </>
  )
}
