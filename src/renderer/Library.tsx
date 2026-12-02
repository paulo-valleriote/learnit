import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { NoteInfo } from '../shared/api'
import { message } from './message'
import { NoteEditor } from './NoteEditor'
import { Settings } from './Settings'

interface Open {
  /** Muda a cada abertura, não a cada renomeação: o editor continua o mesmo. */
  key: number
  note: NoteInfo
  body: string
  fresh: boolean
}

const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })

export function Library() {
  const [subjects, setSubjects] = useState<string[]>([])
  const [subject, setSubject] = useState<string>()
  const [notes, setNotes] = useState<NoteInfo[]>([])
  const [open, setOpen] = useState<Open>()
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const flush = useRef(() => true)
  const opening = useRef(0)

  const attempt = (action: () => Promise<void>) => {
    setError('')
    void action().catch((reason) => setError(message(reason)))
  }

  useEffect(() => {
    attempt(async () => setSubjects(await window.learnit.listSubjects()))
  }, [])

  // Cada abertura tem um número; resposta de uma abertura que ficou para trás é descartada.
  const show = async (inSubject: string, note: NoteInfo | undefined, ticket: number, fresh = false) => {
    if (!note) return setOpen(undefined)
    const body = await window.learnit.readNote(inSubject, note.file)
    // Entre o clique e a leitura a pessoa pode ter digitado na Nota anterior.
    if (ticket === opening.current && flush.current()) setOpen({ key: ticket, note, body, fresh })
  }

  // Quem não consegue salvar a Nota aberta fica nela.
  const leaving = (action: (ticket: number) => Promise<void>) => {
    if (!flush.current()) return
    const ticket = ++opening.current
    attempt(() => action(ticket))
  }

  const openSubject = (name: string) =>
    leaving(async (ticket) => {
      setSubject(name)
      setNotes([])
      setOpen(undefined)
      const list = await window.learnit.listNotes(name)
      if (ticket !== opening.current) return
      setNotes(list)
      await show(name, list[0], ticket)
    })

  const openNote = (note: NoteInfo) =>
    leaving(async (ticket) => {
      setOpen(undefined)
      await show(subject!, note, ticket)
    })

  const addNote = () =>
    leaving(async (ticket) => {
      const note = await window.learnit.createNote(subject!)
      const list = await window.learnit.listNotes(subject!)
      if (ticket !== opening.current) return
      setNotes(list)
      await show(subject!, note, ticket, true)
    })

  const addSubject = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name'))
    attempt(async () => {
      const created = await window.learnit.createSubject(name)
      setAdding(false)
      setSubjects(await window.learnit.listSubjects())
      openSubject(created)
    })
  }

  const renamed = (from: string, to: string) =>
    setNotes((list) => list.map((note) => (note.file === from ? { ...note, file: to, title: to.slice(0, -3) } : note)))

  return (
    <div className="columns">
      <nav className="subjects" aria-label="Subjects">
        <div className="heading">
          <h2>Subjects</h2>
          <button className="quiet" onClick={() => setAdding(true)}>
            + Subject
          </button>
        </div>
        {adding && (
          <form onSubmit={addSubject}>
            <input
              name="name"
              aria-label="Subject name"
              autoFocus
              onKeyDown={(event) => event.key === 'Escape' && setAdding(false)}
            />
          </form>
        )}
        <ul>
          {subjects.map((name) => (
            <li key={name}>
              <button className="item" aria-current={name === subject} onClick={() => openSubject(name)}>
                {name}
              </button>
            </li>
          ))}
        </ul>
        <Settings />
      </nav>
      <section className="notes" aria-label="Notes">
        <div className="heading">
          <h2>{subject ?? 'Notes'}</h2>
          {subject && (
            <button className="quiet" onClick={addNote}>
              + Note
            </button>
          )}
        </div>
        <ul>
          {notes.map((note) => (
            <li key={note.file}>
              <button className="item" aria-current={note.file === open?.note.file} onClick={() => openNote(note)}>
                <span>{note.title}</span>
                <small>{date.format(new Date(note.created))}</small>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <main className="sheet">
        {error && <p role="alert">{error}</p>}
        {open && subject && (
          <NoteEditor
            key={open.key}
            subject={subject}
            note={open.note}
            body={open.body}
            autoFocus={open.fresh}
            flushRef={flush}
            onRenamed={(from, to) => {
              renamed(from, to)
              setOpen((current) =>
                current?.note.file === from
                  ? { ...current, note: { ...current.note, file: to, title: to.slice(0, -3) } }
                  : current,
              )
            }}
          />
        )}
      </main>
    </div>
  )
}
