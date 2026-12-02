import { useLayoutEffect, useRef, useState } from 'react'
import type { NoteInfo } from '../shared/api'
import { externalChange } from './external'

const SAVE_AFTER = 1000
const RETRY_AFTER = 2000

export interface EditorHandle {
  /** Grava o que estiver pendente; devolve `false` se algo ficou sem salvar. */
  flush: () => boolean
  /** Ao deixar a Nota: descarta a recém-criada sem texto e devolve o arquivo descartado. */
  abandon: () => string | undefined
  /** Há texto que não foi gravado no arquivo. */
  pending: () => boolean
  /** Confere o arquivo depois de uma mudança por fora. */
  sync: () => Promise<void>
}

export const NO_EDITOR: EditorHandle = {
  flush: () => true,
  abandon: () => undefined,
  pending: () => false,
  sync: async () => {},
}

interface Props {
  subject: string
  note: NoteInfo
  body: string
  /** Criada agora: ganha o foco e, sem texto, não sobrevive a ser deixada. */
  fresh: boolean
  handle: { current: EditorHandle }
  onRenamed: (from: string, to: string) => void
  /** O arquivo sumiu por fora e não havia nada pendente. */
  onGone: () => void
}

export function NoteEditor({ subject, note, body, fresh, handle, onRenamed, onGone }: Props) {
  const [text, setText] = useState(body)
  const [title, setTitle] = useState(note.title)
  const [error, setError] = useState('')
  const [unsaved, setUnsaved] = useState('')
  const [notice, setNotice] = useState('')
  const file = useRef(note.file)
  const latest = useRef(body)
  const saved = useRef(body)
  const timer = useRef<number>(undefined)
  const disposable = useRef(fresh && !body.trim())

  const save = (): boolean => {
    window.clearTimeout(timer.current)
    if (latest.current === saved.current) return true
    const result = window.learnit.saveNote(subject, file.current, latest.current)
    if (!result.ok) {
      setUnsaved(result.error)
      // Enquanto o texto não entrar no disco, tenta de novo sozinho.
      timer.current = window.setTimeout(save, RETRY_AFTER)
      return false
    }
    saved.current = latest.current
    setUnsaved('')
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
    setError('')
    if (result.value !== from) onRenamed(from, result.value)
    return true
  }

  const abandon = () => {
    if (!disposable.current) return undefined
    const result = window.learnit.discardNote(subject, file.current)
    return result.ok && result.value ? file.current : undefined
  }

  // Spec, seção 3: sem pendência o arquivo novo é carregado; com pendência, o texto vai para `(conflict)`.
  const sync = async () => {
    const from = file.current
    const disk = await window.learnit.readNote(subject, from).catch(() => undefined)
    const change = externalChange(disk, saved.current, latest.current !== saved.current)
    if (change === 'keep') return
    if (change === 'gone') return onGone()
    if (change === 'reload') {
      setText(disk!)
      latest.current = saved.current = disk!
      return
    }
    const body = latest.current
    const name = await window.learnit.conflictNote(subject, from.slice(0, -3), note.created, body)
    file.current = name
    titleRef.current = name.slice(0, -3)
    setTitle(titleRef.current)
    saved.current = body
    setUnsaved('')
    setNotice(`The note changed outside learn it. Your text was saved as ${name}.`)
    onRenamed(from, name)
    if (latest.current !== saved.current) timer.current = window.setTimeout(save, SAVE_AFTER)
  }

  // Em efeito, não na renderização: a limpeza do editor anterior roda antes deste.
  useLayoutEffect(() => {
    handle.current = {
      flush: () => save() && rename(),
      abandon,
      pending: () => latest.current !== saved.current,
      sync,
    }
    return () => {
      handle.current = NO_EDITOR
    }
  })

  useLayoutEffect(() => {
    const flush = () => void handle.current.flush()
    window.addEventListener('blur', flush)
    return () => {
      window.removeEventListener('blur', flush)
      window.clearTimeout(timer.current)
    }
  }, [handle])

  const type = (value: string) => {
    setText(value)
    latest.current = value
    if (value.trim()) disposable.current = false
    setNotice('')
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
      {unsaved && (
        <div className="unsaved" role="alert">
          <p>Not saved. {unsaved}</p>
          <button onClick={() => save()}>Try again</button>
          <button onClick={() => void window.learnit.copyText(latest.current)}>Copy text</button>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      <textarea
        aria-label="Note text"
        value={text}
        autoFocus={fresh}
        onChange={(event) => type(event.target.value)}
        onBlur={() => save()}
      />
    </article>
  )
}
