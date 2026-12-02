import { useLayoutEffect, useRef, useState } from 'react'
import type { NoteInfo } from '../shared/api'

const SAVE_AFTER = 1000

export interface EditorHandle {
  /** Grava o que estiver pendente; devolve `false` se algo ficou sem salvar. */
  flush: () => boolean
  /** Ao deixar a Nota: descarta a recém-criada sem texto e devolve o arquivo descartado. */
  abandon: () => string | undefined
}

export const NO_EDITOR: EditorHandle = { flush: () => true, abandon: () => undefined }

interface Props {
  subject: string
  note: NoteInfo
  body: string
  /** Criada agora: ganha o foco e, sem texto, não sobrevive a ser deixada. */
  fresh: boolean
  handle: { current: EditorHandle }
  onRenamed: (from: string, to: string) => void
}

export function NoteEditor({ subject, note, body, fresh, handle, onRenamed }: Props) {
  const [text, setText] = useState(body)
  const [title, setTitle] = useState(note.title)
  const [error, setError] = useState('')
  const file = useRef(note.file)
  const latest = useRef(body)
  const saved = useRef(body)
  const timer = useRef<number>(undefined)
  const disposable = useRef(fresh && !body.trim())

  const save = () => {
    window.clearTimeout(timer.current)
    if (latest.current === saved.current) return true
    const result = window.learnit.saveNote(subject, file.current, latest.current)
    if (!result.ok) {
      setError(`Not saved. ${result.error}`)
      return false
    }
    saved.current = latest.current
    setError('')
    return true
  }

  const titleRef = useRef(title)
  const rename = () => {
    const from = file.current
    if (titleRef.current === from.slice(0, -3)) return true
    const result = window.learnit.renameNote(subject, from, titleRef.current)
    if (!result.ok) {
      setError(`Not renamed. ${result.error}`)
      return false
    }
    file.current = result.value
    titleRef.current = result.value.slice(0, -3)
    setTitle(titleRef.current)
    if (result.value !== from) onRenamed(from, result.value)
    return true
  }

  const abandon = () => {
    if (!disposable.current) return undefined
    const result = window.learnit.discardNote(subject, file.current)
    return result.ok && result.value ? file.current : undefined
  }

  // Em efeito, não na renderização: a limpeza do editor anterior roda antes deste.
  useLayoutEffect(() => {
    handle.current = { flush: () => save() && rename(), abandon }
    return () => {
      handle.current = NO_EDITOR
    }
  })

  useLayoutEffect(() => {
    const flush = () => void handle.current.flush()
    // Impedir o descarregamento mantém a janela aberta com o texto que não foi salvo.
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!handle.current.flush()) event.preventDefault()
      else handle.current.abandon()
    }
    window.addEventListener('blur', flush)
    window.addEventListener('beforeunload', beforeUnload)
    return () => {
      window.removeEventListener('blur', flush)
      window.removeEventListener('beforeunload', beforeUnload)
      window.clearTimeout(timer.current)
    }
  }, [handle])

  const type = (value: string) => {
    setText(value)
    latest.current = value
    if (value.trim()) disposable.current = false
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(save, SAVE_AFTER)
  }

  return (
    <article className="note">
      <input
        className="note-title"
        aria-label="Title"
        value={title}
        onChange={(event) => setTitle((titleRef.current = event.target.value))}
        onBlur={rename}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
      {error && <p role="alert">{error}</p>}
      <textarea
        aria-label="Note text"
        value={text}
        autoFocus={fresh}
        onChange={(event) => type(event.target.value)}
        onBlur={save}
      />
    </article>
  )
}
