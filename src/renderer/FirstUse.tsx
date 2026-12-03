import { useState } from 'react'
import { ClaudeStatus } from './ClaudeStatus'
import { message } from './message'
import { useClaude } from './useClaude'

export function FirstUse({ suggested, onDone }: { suggested: string; onDone: (folder: string) => void }) {
  const [folder, setFolder] = useState(suggested)
  // Depois da pasta, o passo opcional de IA; a pasta já está salva quando ele aparece.
  const [saved, setSaved] = useState<string>()
  const [error, setError] = useState('')
  const claude = useClaude()

  const choose = async () => setFolder((await window.learnit.chooseFolder()) ?? folder)
  const confirm = () => window.learnit.confirmFolder().then(setSaved, (reason) => setError(message(reason)))

  if (saved) {
    return (
      <main className="first-use">
        <h1>Use AI for your notes?</h1>
        <p>
          Organize and Slides use Claude Code, installed on this computer and signed in with your Claude account.
          Optional: you can set it up later in Settings.
        </p>
        <ClaudeStatus
          actions={
            claude.state?.status === 'ready' ? (
              <button className="primary" onClick={() => onDone(saved)}>
                Continue
              </button>
            ) : (
              <button className="quiet" onClick={() => onDone(saved)}>
                Skip for now
              </button>
            )
          }
        />
      </main>
    )
  }

  return (
    <main className="first-use">
      <h1>Where should your notes live?</h1>
      <p>Each subject is a folder and each note is a Markdown file you can open anywhere.</p>
      <code>{folder}</code>
      <div className="actions">
        <button onClick={choose}>Choose another folder</button>
        <button className="primary" onClick={confirm}>
          Continue
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </main>
  )
}
