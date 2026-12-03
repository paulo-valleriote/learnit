import { useEffect, useRef, useState } from 'react'
import { isTheme, THEMES, type Theme } from '../shared/theme'
import { message } from './message'

const LABELS: Record<Theme, string> = { system: 'System', light: 'Light', dark: 'Dark' }

interface Props {
  folder: string
  onChangeFolder: () => Promise<void>
}

export function Settings({ folder, onChangeFolder }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [theme, setTheme] = useState<Theme>('system')
  const [error, setError] = useState('')
  const [logsError, setLogsError] = useState('')

  useEffect(() => {
    void window.learnit.getTheme().then(setTheme)
  }, [])

  const choose = (value: string) => {
    if (!isTheme(value)) return
    setTheme(value)
    void window.learnit.setTheme(value)
  }

  return (
    <>
      <button
        className="settings-button"
        onClick={() => {
          setError('')
          dialog.current?.showModal()
        }}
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
        <section className="folder" aria-labelledby="folder-title">
          <h2 id="folder-title">Notes folder</h2>
          <code>{folder}</code>
          <p>Changing it doesn't move or copy any notes.</p>
          <button onClick={() => void onChangeFolder().catch((reason) => setError(message(reason)))}>
            Choose another folder
          </button>
          {error && <p role="alert">{error}</p>}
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
