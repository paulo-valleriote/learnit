import { message } from './message'
import { megabytes, percent, useModel } from './useModel'
import { useState } from 'react'

/** Barra inferior do download do modelo; some quando não há nada em andamento nem falha. */
export function DownloadBar() {
  const model = useModel()
  const [error, setError] = useState('')

  if (model?.status === 'downloading') {
    return (
      <div className="bottom-bar">
        <span>
          <span role="status">Downloading transcription model</span>: {percent(model)}% ({megabytes(model.received)} of {megabytes(model.total)})
        </span>
        <progress value={model.received} max={model.total} aria-label="Model download" />
        <button onClick={() => void window.learnit.cancelModel()}>Cancel</button>
      </div>
    )
  }
  if (model?.error) {
    const retry = () => {
      setError('')
      window.learnit.startModel().catch((reason) => setError(message(reason)))
    }
    return (
      <div className="bottom-bar" role="alert">
        <span>{model.error}</span>
        <button onClick={retry}>Try again</button>
        {error && <span>{error}</span>}
      </div>
    )
  }
  return null
}
