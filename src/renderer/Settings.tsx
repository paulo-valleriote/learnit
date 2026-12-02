import { useEffect, useRef, useState } from 'react'
import { isTheme, THEMES, type Theme } from '../shared/theme'

const LABELS: Record<Theme, string> = { system: 'System', light: 'Light', dark: 'Dark' }

export function Settings() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [theme, setTheme] = useState<Theme>('system')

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
      <button className="settings-button" onClick={() => dialog.current?.showModal()}>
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
        <form method="dialog">
          <button>Close</button>
        </form>
      </dialog>
    </>
  )
}
