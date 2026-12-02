import { useState } from 'react'
import { message } from './message'

export function FirstUse({ suggested, onDone }: { suggested: string; onDone: (folder: string) => void }) {
  const [folder, setFolder] = useState(suggested)
  const [error, setError] = useState('')

  const choose = async () => setFolder((await window.learnit.chooseFolder()) ?? folder)
  const confirm = () => window.learnit.confirmFolder().then(onDone, (reason) => setError(message(reason)))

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
