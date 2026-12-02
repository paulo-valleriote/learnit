import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { NoteInfo } from '../shared/api'
import { ConfirmDelete } from './ConfirmDelete'
import { message } from './message'
import { NO_EDITOR, NoteEditor } from './NoteEditor'
import { Settings } from './Settings'

interface Open {
  /** Muda a cada abertura, não a cada renomeação: o editor continua o mesmo. */
  key: number
  note: NoteInfo
  body: string
  fresh: boolean
}

const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })

export function Library({ folder, onFolder }: { folder: string; onFolder: (folder: string) => void }) {
  const [subjects, setSubjects] = useState<string[]>([])
  const [subject, setSubject] = useState<string>()
  const [notes, setNotes] = useState<NoteInfo[]>([])
  const [open, setOpen] = useState<Open>()
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState<'note' | 'subject'>()
  const editor = useRef(NO_EDITOR)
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
    if (ticket === opening.current && editor.current.flush()) setOpen({ key: ticket, note, body, fresh })
  }

  // Quem não consegue salvar a Nota aberta fica nela.
  const leave = () => {
    if (!editor.current.flush()) return false
    const discarded = editor.current.abandon()
    if (discarded) {
      editor.current = NO_EDITOR
      forget(discarded)
      setOpen(undefined)
    }
    return true
  }

  const leaving = (action: (ticket: number) => Promise<void>) => {
    if (!leave()) return
    setRenaming(false)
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

  const openNote = (note: NoteInfo) => {
    if (note.file === open?.note.file) return
    leaving(async (ticket) => {
      setOpen(undefined)
      await show(subject!, note, ticket)
    })
  }

  const addNote = () =>
    leaving(async (ticket) => {
      const note = await window.learnit.createNote(subject!)
      const list = await window.learnit.listNotes(subject!)
      // Deixada para trás antes de aparecer: abandonada sem texto.
      if (ticket !== opening.current) return void window.learnit.discardNote(subject!, note.file)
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

  const forget = (file: string) => setNotes((list) => list.filter((note) => note.file !== file))

  // A Nota aberta saiu do Assunto: abre a que ficou no lugar dela.
  const removeOpen = (file: string) => {
    const at = notes.findIndex((note) => note.file === file)
    const next = notes[at + 1] ?? notes[at - 1]
    const ticket = ++opening.current
    editor.current = NO_EDITOR
    forget(file)
    setOpen(undefined)
    attempt(() => show(subject!, next, ticket))
  }

  const move = (target: string) => {
    if (!editor.current.flush()) return
    const result = window.learnit.moveNote(subject!, open!.note.file, target)
    if (!result.ok) return setError(`Not moved. ${result.error}`)
    setError('')
    removeOpen(open!.note.file)
  }

  const renameSubject = (name: string) => {
    setRenaming(false)
    if (name === subject || !editor.current.flush()) return
    const result = window.learnit.renameSubject(subject!, name)
    if (!result.ok) return setError(`Not renamed. ${result.error}`)
    setSubject(result.value)
    attempt(async () => setSubjects(await window.learnit.listSubjects()))
  }

  const askDelete = (what: 'note' | 'subject') => {
    if (editor.current.flush()) setDeleting(what)
  }

  const remove = async () => {
    if (deleting === 'note') {
      await window.learnit.deleteNote(subject!, open!.note.file)
      removeOpen(open!.note.file)
    } else {
      await window.learnit.deleteSubject(subject!)
      opening.current++
      editor.current = NO_EDITOR
      setSubject(undefined)
      setNotes([])
      setOpen(undefined)
      setSubjects(await window.learnit.listSubjects())
    }
    setError('')
    setDeleting(undefined)
  }

  // Trocar de pasta não move nem copia: o que está aberto é gravado antes, na pasta atual.
  const changeFolder = async () => {
    const chosen = await window.learnit.chooseFolder()
    if (!chosen || chosen === folder || !leave()) return
    onFolder(await window.learnit.confirmFolder())
  }

  const others = subjects.filter((name) => name !== subject)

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
        <Settings folder={folder} onChangeFolder={changeFolder} />
      </nav>
      <section className="notes" aria-label="Notes">
        <div className="heading">
          {renaming ? (
            <input
              aria-label="New subject name"
              defaultValue={subject}
              autoFocus
              onFocus={(event) => event.currentTarget.select()}
              onBlur={(event) => renameSubject(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
                if (event.key !== 'Escape') return
                // Se a remoção do campo ainda disparar o blur, ele não renomeia.
                event.currentTarget.value = subject!
                setRenaming(false)
              }}
            />
          ) : (
            <>
              <h2>{subject ?? 'Notes'}</h2>
              {subject && (
                <div className="tools">
                  <button
                    className="quiet only-icon"
                    aria-label="Rename subject"
                    title="Rename subject"
                    onClick={() => setRenaming(true)}
                  >
                    <span className="icon icon-rename" aria-hidden="true" />
                  </button>
                  <button
                    className="quiet only-icon"
                    aria-label="Delete subject"
                    title="Delete subject"
                    onClick={() => askDelete('subject')}
                  >
                    <span className="icon icon-delete" aria-hidden="true" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
        {subject && (
          <button className="add-note" onClick={addNote}>
            + Note
          </button>
        )}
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
          <div className="note-tools" role="toolbar" aria-label="Note actions">
            <button
              aria-label="Move"
              popoverTarget="move-menu"
              disabled={others.length === 0}
              title={others.length === 0 ? 'Create another subject to move this note' : 'Move to another subject'}
            >
              <span className="icon icon-move" aria-hidden="true" />
              <span className="label">Move</span>
            </button>
            <div id="move-menu" className="menu" popover="auto" aria-label="Move to">
              <p>Move to</p>
              {others.map((name) => (
                <button
                  key={name}
                  className="item"
                  popoverTarget="move-menu"
                  popoverTargetAction="hide"
                  onClick={() => move(name)}
                >
                  {name}
                </button>
              ))}
            </div>
            <button aria-label="Delete" title="Delete note" onClick={() => askDelete('note')}>
              <span className="icon icon-delete" aria-hidden="true" />
              <span className="label">Delete</span>
            </button>
          </div>
        )}
        {open && subject && (
          <NoteEditor
            key={open.key}
            subject={subject}
            note={open.note}
            body={open.body}
            fresh={open.fresh}
            handle={editor}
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
      {deleting && (
        <ConfirmDelete
          name={deleting === 'note' ? open!.note.title : subject!}
          consequence={
            deleting === 'note'
              ? 'The note goes to the Recycle Bin.'
              : `The subject folder goes to the Recycle Bin with ${notes.length === 1 ? '1 note' : `${notes.length} notes`} and everything else in it.`
          }
          onConfirm={remove}
          onCancel={() => setDeleting(undefined)}
        />
      )}
    </div>
  )
}
