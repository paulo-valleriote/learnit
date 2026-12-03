import { useEffect, useRef, useState } from 'react'
import { message } from './message'
import { megabytes, percent, useModel } from './useModel'

interface Props {
  open: boolean
  onClose: () => void
}

/** Confirmação antes do primeiro download, com aviso de licença (spec, seções 4 e 6). */
export function ModelDialog({ open, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const model = useModel()
  const [error, setError] = useState('')

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) element.showModal()
    if (!open && element.open) element.close()
  }, [open])

  // Depois de confirmar, o andamento fica na barra inferior: a caixa se fecha.
  const start = () => {
    setError('')
    window.learnit.startModel().then(
      () => dialog.current?.close(),
      (reason) => setError(message(reason)),
    )
  }

  return (
    <dialog ref={dialog} aria-labelledby="model-title" onClose={onClose}>
      <h1 id="model-title">Transcription model</h1>
      {model?.status === 'ready' && <p>The model is ready on this computer.</p>}
      {model?.status === 'downloading' && (
        <p>
          Downloading: {percent(model)}% ({megabytes(model.received)} of {megabytes(model.total)}).
        </p>
      )}
      {model && model.status !== 'ready' && model.status !== 'downloading' && (
        <>
          <p>
            Dictation needs the medium model, about {megabytes(model.total)}, downloaded once to this computer.
            {model.status === 'partial' && ` ${megabytes(model.received)} is already downloaded and will resume.`}
          </p>
          <p>
            License: MIT, from the whisper.cpp model repository on huggingface.co. Only the download goes to Hugging
            Face; your audio never leaves this computer.
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <form method="dialog">
        {model && (model.status === 'missing' || model.status === 'partial') && (
          <button type="button" className="primary" onClick={start}>
            {model.status === 'partial' ? 'Resume download' : 'Download'}
          </button>
        )}
        <button>Close</button>
      </form>
    </dialog>
  )
}
