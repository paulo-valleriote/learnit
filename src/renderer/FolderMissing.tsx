import { useState } from 'react'
import { message } from './message'

interface Props {
  folder: string
  /** Texto que ainda não foi gravado, se houver. */
  unsaved: () => string | undefined
  onRetry: () => void
  onDone: (folder: string) => void
}

// Spec, seção 3: a pasta raiz sumida não é recriada; a pessoa decide o que fazer.
export function FolderMissing({ folder, unsaved, onRetry, onDone }: Props) {
  const [error, setError] = useState('')
  const [asking, setAsking] = useState(false)

  const choose = async () => {
    try {
      if (await window.learnit.chooseFolder()) onDone(await window.learnit.confirmFolder())
    } catch (reason) {
      setError(message(reason))
    }
  }

  // Trocar de pasta refaz a tela do editor: texto não salvo pergunta antes e oferece copiar.
  const request = () => (unsaved() === undefined ? void choose() : setAsking(true))

  return (
    <main className="first-use">
      <h1>Your notes folder isn't available</h1>
      <p>learn it won't create it again. Reconnect the drive or the sync, then try again.</p>
      <code>{folder}</code>
      {asking && (
        <div className="unsaved" role="alert">
          <p>Your last changes aren't saved. Choosing another folder loses them.</p>
          <button onClick={() => void window.learnit.copyText(unsaved() ?? '')}>Copy text</button>
          <button onClick={() => (setAsking(false), void choose())}>Choose anyway</button>
        </div>
      )}
      <div className="actions">
        <button onClick={onRetry}>Try again</button>
        <button onClick={request}>Choose another folder</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </main>
  )
}
