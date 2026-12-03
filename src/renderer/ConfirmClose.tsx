import { useEffect, useRef } from 'react'

interface Props {
  /** Ditado em curso, e não texto sem gravar. */
  dictating?: boolean
  onKeep: () => void
  onClose: () => void
}

export function ConfirmClose({ dictating = false, onKeep, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => dialog.current?.showModal(), [])

  return (
    <dialog ref={dialog} aria-labelledby="close-title" onCancel={(event) => (event.preventDefault(), onKeep())}>
      {dictating ? (
        <>
          <h1 id="close-title">Close while dictating?</h1>
          <p>Dictation is still running. Wait for it to finish, or close now and lose the text not yet written.</p>
        </>
      ) : (
        <>
          <h1 id="close-title">Close with text not saved?</h1>
          <p>Your last changes couldn't be saved to the note. Closing now loses them.</p>
        </>
      )}
      <form method="dialog" onSubmit={(event) => event.preventDefault()}>
        <button type="button" autoFocus onClick={onKeep}>
          {dictating ? 'Wait' : 'Keep open'}
        </button>
        <button type="button" className="danger" onClick={onClose}>
          {dictating ? 'Close and lose it' : 'Close anyway'}
        </button>
      </form>
    </dialog>
  )
}
