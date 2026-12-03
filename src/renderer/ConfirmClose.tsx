import { useEffect, useRef } from 'react'

interface Props {
  /** O que segura o fechamento: texto sem gravar, ditado em curso ou Organizar rodando. */
  reason: 'text' | 'dictation' | 'organize'
  onKeep: () => void
  onClose: () => void
}

export function ConfirmClose({ reason, onKeep, onClose }: Props) {
  const dictating = reason === 'dictation'
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => dialog.current?.showModal(), [])

  return (
    <dialog ref={dialog} aria-labelledby="close-title" onCancel={(event) => (event.preventDefault(), onKeep())}>
      {reason === 'organize' ? (
        <>
          <h1 id="close-title">Close while organizing?</h1>
          <p>Organizing is still running. Closing now stops it, and nothing is saved.</p>
        </>
      ) : dictating ? (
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
          {reason === 'organize' ? 'Close and stop' : dictating ? 'Close and lose it' : 'Close anyway'}
        </button>
      </form>
    </dialog>
  )
}
