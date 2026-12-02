import { useEffect, useRef, useState } from 'react'
import { message } from './message'

interface Props {
  name: string
  consequence: string
  onConfirm: () => Promise<void>
  onCancel: () => void
}

export function ConfirmDelete({ name, consequence, onConfirm, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => dialog.current?.showModal(), [])

  const confirm = () => {
    setBusy(true)
    setError('')
    void onConfirm().catch((reason) => {
      setError(message(reason))
      setBusy(false)
    })
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="delete-title"
      // `Esc` no meio da exclusão não fecha: o resultado ainda vem.
      onCancel={(event) => (busy ? event.preventDefault() : onCancel())}
    >
      <h1 id="delete-title">Delete “{name}”?</h1>
      <p>{consequence}</p>
      {error && <p role="alert">{error}</p>}
      <form method="dialog" onSubmit={(event) => event.preventDefault()}>
        <button type="button" autoFocus disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="danger" disabled={busy} onClick={confirm}>
          Delete
        </button>
      </form>
    </dialog>
  )
}
