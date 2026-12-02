import { useState } from 'react'
import { message } from './message'

interface Props {
  folder: string
  onRetry: () => void
  onDone: (folder: string) => void
}

// Spec, seção 3: a pasta raiz sumida não é recriada; a pessoa decide o que fazer.
export function FolderMissing({ folder, onRetry, onDone }: Props) {
  const [error, setError] = useState('')

  const choose = async () => {
    try {
      if (await window.learnit.chooseFolder()) onDone(await window.learnit.confirmFolder())
    } catch (reason) {
      setError(message(reason))
    }
  }

  return (
    <main className="first-use">
      <h1>Your notes folder isn't available</h1>
      <p>learn it won't create it again. Reconnect the drive or the sync, then try again.</p>
      <code>{folder}</code>
      <div className="actions">
        <button onClick={onRetry}>Try again</button>
        <button onClick={() => void choose()}>Choose another folder</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </main>
  )
}
