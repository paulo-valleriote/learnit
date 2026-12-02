import { useEffect, useRef } from 'react'

interface Props {
  onKeep: () => void
  onClose: () => void
}

export function ConfirmClose({ onKeep, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => dialog.current?.showModal(), [])

  return (
    <dialog ref={dialog} aria-labelledby="close-title" onCancel={(event) => (event.preventDefault(), onKeep())}>
      <h1 id="close-title">Close with text not saved?</h1>
      <p>Your last changes couldn't be saved to the note. Closing now loses them.</p>
      <form method="dialog" onSubmit={(event) => event.preventDefault()}>
        <button type="button" autoFocus onClick={onKeep}>
          Keep open
        </button>
        <button type="button" className="danger" onClick={onClose}>
          Close anyway
        </button>
      </form>
    </dialog>
  )
}
