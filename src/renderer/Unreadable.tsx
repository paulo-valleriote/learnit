import { useState } from 'react'
import type { NoteInfo } from '../shared/api'

interface Props {
  note: NoteInfo
  onRename: (title: string) => void
  onRetry: () => void
  onReveal: () => void
}

// Nota que não abre: mostra o motivo e não tem editor, então nada é alterado.
export function Unreadable({ note, onRename, onRetry, onReveal }: Props) {
  const [title, setTitle] = useState(note.title)

  return (
    <article className="note">
      <input
        className="note-title"
        aria-label="Title"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        onBlur={() => title !== note.title && onRename(title)}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
      <p role="alert">Can't open this note. {note.unreadable}</p>
      <p>learn it doesn't change it. You can still move, rename or delete it.</p>
      <div className="actions">
        <button onClick={onRetry}>Try again</button>
        <button onClick={onReveal}>Show in Explorer</button>
      </div>
    </article>
  )
}
