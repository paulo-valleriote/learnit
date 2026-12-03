import type { DictationView } from './dictation/useDictation'

interface Props {
  view: DictationView
  /** Título da Nota que recebe o ditado. */
  note?: string
  onStop: () => void
  onRetry: () => void
  onDiscard: () => void
  onDismiss: () => void
}

/** Barra inferior do Ditado: Nota, nível, o que falta e parar. Some quando não há nada a mostrar. */
export function DictationBar({ view, note, onStop, onRetry, onDiscard, onDismiss }: Props) {
  if (view.failed) {
    return (
      <div className="bottom-bar" role="alert">
        <span>{view.failed}</span>
        <button onClick={onRetry}>Try again</button>
        <button onClick={onDiscard}>Discard</button>
      </div>
    )
  }
  if (view.phase === 'idle') {
    return view.notice ? (
      <div className="bottom-bar" role="status">
        <span>{view.notice}</span>
        <button onClick={onDismiss}>Dismiss</button>
      </div>
    ) : null
  }
  const live = view.phase === 'recording' || view.phase === 'preparing'
  return (
    <div className="bottom-bar" role="status">
      <span>
        {view.phase === 'preparing' ? 'Preparing dictation' : view.phase === 'stopping' ? 'Finishing dictation' : 'Dictating'}
        {note && ` into ${note}`}
        {view.left > 0 && ` · ${view.left} left`}
        {view.notice && ` · ${view.notice}`}
      </span>
      {live && <progress value={view.level} max={1} aria-label="Microphone level" />}
      {live && (
        <button onClick={onStop} aria-label="Stop dictation">
          Stop
        </button>
      )}
    </div>
  )
}
