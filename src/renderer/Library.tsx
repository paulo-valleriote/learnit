import { useEffect, useRef, useState, type FormEvent, type MutableRefObject } from 'react'
import type { NoteInfo, OrganizeState } from '../shared/api'
import { ConfirmDelete } from './ConfirmDelete'
import { drawersFor } from './layout'
import { message } from './message'
import { NO_EDITOR, NoteEditor } from './NoteEditor'
import { Settings } from './Settings'
import { ModelDialog } from './ModelDialog'
import { Unreadable } from './Unreadable'
import { DictationBar } from './DictationBar'
import { useDictation, type Piece } from './dictation/useDictation'
import { listMicrophones } from './dictation/capture'
import { appendPieces } from '../shared/insert'
import { isAutoTitle, preview } from '../shared/preview'
import { OrganizedView } from './Organized'
import { SlidesView } from './Slides'
import { OrganizeBar } from './OrganizeBar'
import { useOrganizeRun } from './useOrganizeRun'

// Rótulo da entrada "Organized version" (spec, seção 4): desatualizada, não conferível, ou contagem de Avisos.
function entryLabel(entry: { outdated: OrganizeState['outdated']; flags: number } | undefined): string {
  if (!entry) return ''
  if (entry.outdated === 'unknown') return "Can't check"
  if (entry.outdated?.length) return 'Outdated'
  if (entry.flags) return `${entry.flags} ${entry.flags === 1 ? 'flag' : 'flags'}`
  return ''
}

interface Open {
  /** Muda a cada abertura, não a cada renomeação: o editor continua o mesmo. */
  key: number
  note: NoteInfo
  body: string
  fresh: boolean
}

// Gaveta é um popover: fecha com Esc e com clique fora, sem código próprio.
const hideDrawer = (id: string) => {
  const drawer = document.getElementById(id)
  if (drawer?.matches(':popover-open')) drawer.hidePopover()
}

function useDrawers() {
  const [width, setWidth] = useState(window.innerWidth)
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return drawersFor(width)
}

const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })

/** O que o App precisa saber do editor para fechar ou trocar de pasta sem perder texto. */
export interface Guard {
  flush: () => boolean
  abandon: () => void
  /** Texto que não foi gravado; `undefined` se nada está pendente. */
  unsaved: () => string | undefined
  /** Há ditado em curso (gravando ou transcrevendo o final). */
  dictating: () => boolean
  /** O ditado parou numa falha e espera "Try again" ou "Discard". */
  halted: () => boolean
}

export function Library({
  folder,
  onFolder,
  guard,
}: {
  folder: string
  onFolder: (folder: string) => void
  guard: MutableRefObject<Guard | undefined>
}) {
  const [subjects, setSubjects] = useState<string[]>([])
  const [subject, setSubject] = useState<string>()
  const [notes, setNotes] = useState<NoteInfo[]>([])
  const [open, setOpen] = useState<Open>()
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const [renaming, setRenaming] = useState(false)
  const run = useOrganizeRun()
  // Entrada "Organized version": "Outdated" ou a contagem de Avisos; `saves` conta as gravações da Nota aberta.
  const [entry, setEntry] = useState<{ outdated: OrganizeState['outdated']; flags: number }>()
  const [saves, setSaves] = useState(0)
  const [deleting, setDeleting] = useState<'note' | 'subject'>()
  const [modelOpen, setModelOpen] = useState(false)
  // Versão organizada ou Slides do Assunto no lugar da Nota aberta.
  const [panel, setPanel] = useState<'organized' | 'slides'>()
  const editor = useRef(NO_EDITOR)
  const opening = useRef(0)
  const drawers = useDrawers()
  // Nota que recebe o ditado. Segue a Nota quando ela é renomeada ou movida; o ditado não para por isso.
  const aimRef = useRef<{ subject: string; file: string } | undefined>(undefined)
  // Trechos que chegaram com a Nota de destino fora da tela, ou com o editor ainda não montado.
  const held = useRef<Piece[]>([])
  // Seleção e texto de quando o ditado começou: só o primeiro trecho a substitui, e só se o texto não mudou.
  const selection = useRef<{ range: { start: number; end: number }; text: string } | undefined>(undefined)
  // Estado atual para os retornos assíncronos (ditado, confirmação): nunca a foto de uma renderização antiga.
  const live = useRef({ open, subject })
  live.current = { open, subject }
  const starting = useRef(false)
  const shownAim = () => {
    const aim = aimRef.current
    const now = live.current
    return aim && now.open && !now.open.note.unreadable && now.subject === aim.subject && now.open.note.file === aim.file && editor.current !== NO_EDITOR
      ? aim
      : undefined
  }
  const dictation = useDictation({
    deliver: (piece) => {
      if (!shownAim()) return held.current.push(piece)
      const first = piece.first && selection.current && editor.current.text() === selection.current.text
      editor.current.insert(piece.text, piece.paragraph, first ? selection.current!.range : undefined)
    },
    onFinish: (delivered) => void finishDictation(delivered),
  })

  // Fim do ditado: o que não entrou na tela vai para o arquivo da Nota (no fim); se não der, fica pendente.
  const finishDictation = async (delivered: number) => {
    const aim = aimRef.current
    const rest = held.current.splice(0)
    if (!aim) return
    if (rest.length) {
      if (shownAim()) {
        for (const piece of rest) editor.current.insert(piece.text, piece.paragraph)
      } else {
        try {
          const body = await window.learnit.readNote(aim.subject, aim.file)
          const outcome = window.learnit.saveNote(aim.subject, aim.file, appendPieces(body, rest), body)
          if (!outcome.ok) throw new Error(outcome.error)
          if (outcome.value !== 'saved') throw new Error('The note changed outside learn it.')
          if (live.current.subject === aim.subject) updatePreview(aim.file, appendPieces(body, rest))
        } catch (reason) {
          // Nada se perde: o texto fica pendente e entra quando a Nota voltar a abrir.
          held.current = rest
          return setError(`Dictated text not saved yet. ${message(reason)}`)
        }
      }
    }
    if (delivered === 0) {
      // Nota criada só para o Ditado e sem nada que saísse: descartada, como qualquer Nota vazia abandonada.
      if (shownAim()) {
        const discarded = editor.current.abandon()
        if (discarded) {
          editor.current = NO_EDITOR
          forget(discarded)
          setOpen(undefined)
        }
      } else {
        window.learnit.discardNote(aim.subject, aim.file)
        if (live.current.subject === aim.subject) setNotes(await window.learnit.listNotes(aim.subject))
      }
    }
    aimRef.current = undefined
  }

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
    // Ilegível não tem editor: aparece com o motivo e nada é lido para edição.
    if (note.unreadable) {
      if (ticket === opening.current) setOpen({ key: ticket, note, body: '', fresh: false })
      return
    }
    const body = await window.learnit.readNote(inSubject, note.file)
    // Entre o clique e a leitura a pessoa pode ter digitado na Nota anterior.
    if (ticket === opening.current && editor.current.flush()) setOpen({ key: ticket, note, body, fresh })
  }

  // Quem não consegue salvar a Nota aberta fica nela.
  const leave = () => {
    if (!editor.current.flush()) return false
    // O ditado ainda aponta para esta Nota: não a descarta, mesmo vazia.
    if (dictation.busy() && open && aimRef.current?.file === open.note.file) return true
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
    setPanel(undefined)
    hideDrawer('subjects-drawer')
    hideDrawer('notes-drawer')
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

  const openPanel = (kind: 'organized' | 'slides') =>
    leaving(async () => {
      setOpen(undefined)
      setPanel(kind)
    })

  // Barra de Organizar ou Slides: volta para a geração do Assunto que está rodando.
  const openPanelOf = (name: string, kind: 'organized' | 'slides') =>
    leaving(async (ticket) => {
      setSubject(name)
      const list = await window.learnit.listNotes(name)
      if (ticket !== opening.current) return
      setNotes(list)
      setOpen(undefined)
      setPanel(kind)
    })

  // Fonte da Versão organizada: abre a Nota, se ainda estiver no Assunto.
  const openFile = (file: string) => {
    const note = notes.find((item) => item.file === file)
    if (!note) return setError('That note is no longer in this subject.')
    openNote(note)
  }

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

  const renamed = (from: string, to: string) => {
    setNotes((list) => list.map((note) => (note.file === from ? { ...note, file: to, title: to.slice(0, -3) } : note)))
    if (aimRef.current?.file === from && aimRef.current.subject === subject) aimRef.current = { subject: subject!, file: to }
  }

  const renamedOpen = (from: string, to: string) => {
    renamed(from, to)
    setOpen((current) =>
      current?.note.file === from ? { ...current, note: { ...current.note, file: to, title: to.slice(0, -3) } } : current,
    )
  }

  // A lista não é relida a cada gravação: o começo do texto acompanha aqui.
  const updatePreview = (file: string, text: string) =>
    setNotes((list) => list.map((note) => (note.file === file ? { ...note, preview: preview(text) } : note)))

  const forget = (file: string) => setNotes((list) => list.filter((note) => note.file !== file))

  // Sem Assunto aberto: a tela volta ao estado inicial da coluna de Notas.
  const closeSubject = () => {
    opening.current++
    editor.current = NO_EDITOR
    setSubject(undefined)
    setNotes([])
    setOpen(undefined)
    setPanel(undefined)
    setRenaming(false)
  }

  // Mudança por fora (spec, seção 3). Assunto sumido sem pendência fecha; com pendência, o texto é salvo.
  const refresh = async () => {
    const names = await window.learnit.listSubjects()
    setSubjects(names)
    if (!subject) return
    if (!names.includes(subject) && !editor.current.pending()) return closeSubject()
    await editor.current.sync()
    const after = await window.learnit.listSubjects()
    setSubjects(after)
    if (after.includes(subject)) setNotes(await window.learnit.listNotes(subject))
  }

  useEffect(() => window.learnit.onFolderChange(() => attempt(refresh)), [subject])

  // Relê ao trocar de Assunto, de Nota ou de tela, ao salvar uma Nota e ao terminar uma geração. Resposta de
  // Assunto anterior é descartada.
  useEffect(() => {
    setEntry(undefined)
    if (!subject) return
    let stale = false
    window.learnit.getOrganized(subject).then(
      (state) => !stale && setEntry({ outdated: state.outdated, flags: state.flags }),
      () => !stale && setEntry(undefined),
    )
    return () => {
      stale = true
    }
  }, [subject, notes, run, open, panel, saves])

  useEffect(() => {
    guard.current = {
      flush: () => editor.current.flush(),
      abandon: () => void editor.current.abandon(),
      unsaved: () => (editor.current.pending() ? editor.current.text() : undefined),
      dictating: () => dictation.busy(),
      halted: () => dictation.halted(),
    }
    return () => {
      guard.current = undefined
    }
  }, [guard])

  const reveal = () => attempt(() => window.learnit.revealNote(subject!, open!.note.file))

  // Trechos que esperaram a Nota de destino entram agora, no fim (o cursor dela se perdeu).
  useEffect(() => {
    if (held.current.length > 0 && shownAim()) for (const piece of held.current.splice(0)) editor.current.insert(piece.text, piece.paragraph)
  }, [open, subject])

  // Dictate: a Nota aberta recebe o ditado; sem Nota aberta no Assunto, cria uma (descartada se nada sair).
  const begin = (note: NoteInfo, fromOpen: boolean, microphone?: string) => {
    aimRef.current = { subject: live.current.subject!, file: note.file }
    selection.current = fromOpen ? { range: editor.current.selection(), text: editor.current.text() } : undefined
    starting.current = false
    void dictation.start(microphone).catch(() => {})
  }
  const dictate = () => {
    if (dictation.busy()) return void dictation.stop()
    if (!live.current.subject || starting.current) return
    starting.current = true
    attempt(async () => {
      try {
        if ((await window.learnit.getModel()).status !== 'ready') {
          starting.current = false
          return setModelOpen(true)
        }
        const microphone = await window.learnit.getMicrophone()
        const now = live.current
        if (now.open && !now.open.note.unreadable) return begin(now.open.note, true, microphone)
        leaving(async (ticket) => {
          try {
            const at = live.current.subject!
            const note = await window.learnit.createNote(at)
            const list = await window.learnit.listNotes(at)
            if (ticket !== opening.current) return void window.learnit.discardNote(at, note.file)
            setNotes(list)
            await show(at, note, ticket, true)
            begin(note, false, microphone)
          } finally {
            starting.current = false
          }
        })
      } finally {
        starting.current = false
      }
    })
  }
  const dictateRef = useRef(dictate)
  dictateRef.current = dictate
  // Ctrl+D alterna o ditado com a janela em foco; a tecla não faz mais nada no editor.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.key.toLowerCase() !== 'd') return
      event.preventDefault()
      dictateRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Tenta de novo a leitura da Nota ilegível: ela pode ter voltado a abrir.
  const retry = () => {
    const file = open!.note.file
    leaving(async (ticket) => {
      const list = await window.learnit.listNotes(subject!)
      setNotes(list)
      await show(subject!, list.find((note) => note.file === file), ticket)
    })
  }

  const renameOpen = (title: string) => {
    const from = open!.note.file
    const result = window.learnit.renameNote(subject!, from, title)
    if (!result.ok) return setError(`Not renamed. ${result.error}`)
    setError('')
    renamedOpen(from, result.value)
  }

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
    if (aimRef.current?.file === open!.note.file && aimRef.current.subject === subject) {
      aimRef.current = { subject: target, file: result.value }
    }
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
    // Apagar a Nota ou o Assunto que recebe o ditado: o ditado para e o texto que ainda não entrou é descartado (a confirmação avisa).
    // Só depois que a exclusão deu certo: se a Lixeira falhar, nada se apaga e o ditado segue.
    const dictated = dictatingHere()
    // Trechos que entraram com a confirmação aberta são gravados antes: nada fica pendente numa Nota que vai sumir,
    // senão a conferência do disco os recriaria como `(conflict)`.
    if (!editor.current.flush()) throw new Error('Not deleted: the note could not be saved first.')
    const dropDictation = () => {
      if (!dictated) return
      aimRef.current = undefined
      held.current = []
      dictation.cancel()
    }
    if (deleting === 'note') {
      await window.learnit.deleteNote(subject!, open!.note.file)
      dropDictation()
      removeOpen(open!.note.file)
    } else {
      await window.learnit.deleteSubject(subject!)
      dropDictation()
      closeSubject()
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
  // O ditado escreve nesta Nota ou neste Assunto (conforme o que está sendo apagado).
  const dictatingHere = () =>
    dictation.busy() &&
    !!aimRef.current &&
    aimRef.current.subject === subject &&
    (deleting === 'subject' || aimRef.current.file === open?.note.file)

  return (
    <>
    <div className="columns">
      <nav
        id="subjects-drawer"
        className={drawers.subjects ? 'subjects drawer' : 'subjects'}
        popover={drawers.subjects ? 'auto' : undefined}
        aria-label="Subjects"
      >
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
        <Settings folder={folder} onChangeFolder={changeFolder} onModel={() => setModelOpen(true)} />
      </nav>
      <section
        id="notes-drawer"
        className={drawers.notes ? 'notes drawer' : 'notes'}
        popover={drawers.notes ? 'auto' : undefined}
        onToggle={(event) => event.newState === 'closed' && setRenaming(false)}
        aria-label="Notes"
      >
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
          <div className="add-row">
            <button className="add-note" onClick={addNote}>
              + Note
            </button>
            <button
              className="add-note with-icon"
              onClick={dictate}
              aria-pressed={dictation.view.phase !== 'idle'}
              aria-keyshortcuts="Control+D"
              title="Dictate (Ctrl+D)"
            >
              <span className="icon icon-mic" aria-hidden="true" />
              Dictate
            </button>
          </div>
        )}
        <ul>
          {notes.map((note) => (
            <li key={note.file}>
              <button className="item" aria-current={note.file === open?.note.file} onClick={() => openNote(note)}>
                <span>{note.title}</span>
                <small className="detail">
                  {note.unreadable ??
                    (isAutoTitle(note.title) ? note.preview || 'Empty note' : date.format(new Date(note.created)))}
                </small>
              </button>
            </li>
          ))}
        </ul>
        {subject && (
          <ul className="panels" aria-label="Generated from this subject">
            <li>
              <button className="item" aria-current={panel === 'organized'} onClick={() => openPanel('organized')}>
                <span>Organized version</span>
                {entryLabel(entry) && <small>{entryLabel(entry)}</small>}
              </button>
            </li>
            <li>
              <button className="item" aria-current={panel === 'slides'} onClick={() => openPanel('slides')}>
                <span>Slides</span>
              </button>
            </li>
          </ul>
        )}
      </section>
      <main className="sheet">
        <h1 className="sr-only">Your notes</h1>
        {(drawers.subjects || drawers.notes) && (
          <div className="drawer-tools" role="toolbar" aria-label="Drawers">
            {drawers.subjects && (
              <button className="quiet" popoverTarget="subjects-drawer">
                Subjects
              </button>
            )}
            {drawers.notes && (
              <button className="quiet" popoverTarget="notes-drawer">
                Notes
              </button>
            )}
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        {open && subject && (
          <div className="note-tools" role="toolbar" aria-label="Note actions">
            <button
              className="quiet"
              aria-label="Move"
              popoverTarget="move-menu"
              disabled={others.length === 0}
              title={others.length === 0 ? 'Create another subject to move this note' : 'Move to another subject'}
            >
              <span className="icon icon-move" aria-hidden="true" />
              <span className="label">Move</span>
            </button>
            <div id="move-menu" className="menu" popover="auto" role="group" aria-label="Move to">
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
            <button className="quiet" aria-label="Delete" title="Delete note" onClick={() => askDelete('note')}>
              <span className="icon icon-delete" aria-hidden="true" />
              <span className="label">Delete</span>
            </button>
          </div>
        )}
        {panel === 'organized' && subject && (
          <OrganizedView key={subject} subject={subject} flagsDrawer={drawers.flags} onOpenNote={openFile} />
        )}
        {panel === 'slides' && subject && <SlidesView key={subject} subject={subject} onOpenNote={openFile} />}
        {open && subject && open.note.unreadable && (
          <Unreadable
            key={open.note.file}
            note={open.note}
            onRename={renameOpen}
            onRetry={retry}
            onReveal={reveal}
          />
        )}
        {open && subject && !open.note.unreadable && (
          <NoteEditor
            key={open.key}
            subject={subject}
            note={open.note}
            body={open.body}
            fresh={open.fresh}
            marking={dictation.view.phase !== 'idle' && aimRef.current?.file === open.note.file}
            handle={editor}
            onRenamed={renamedOpen}
            onSaved={(file, text) => {
              updatePreview(file, text)
              setSaves((count) => count + 1)
            }}
            onGone={() => setOpen(undefined)}
          />
        )}
      </main>
      <ModelDialog open={modelOpen} onClose={() => setModelOpen(false)} />
      {deleting && (
        <ConfirmDelete
          name={deleting === 'note' ? open!.note.title : subject!}
          consequence={[
            deleting === 'note'
              ? 'The note goes to the Recycle Bin.'
              : `The subject folder goes to the Recycle Bin with ${notes.length === 1 ? '1 note' : `${notes.length} notes`} and everything else in it.`,
            deleting === 'subject' && run?.subject === subject && 'Organizing this subject stops, and nothing is saved.',
            dictatingHere() && 'Dictation in progress stops, and dictated text not yet written is discarded.',
          ]
            .filter(Boolean)
            .join(' ')}
          onConfirm={remove}
          onCancel={() => setDeleting(undefined)}
        />
      )}
    </div>
    {run && <OrganizeBar run={run} onBack={(name, kind) => openPanelOf(name, kind === 'slides' ? 'slides' : 'organized')} />}
    <DictationBar
      view={dictation.view}
      note={aimRef.current?.file.slice(0, -3)}
      onStop={() => void dictation.stop()}
      onRetry={dictation.retry}
      onDiscard={dictation.discard}
      onDismiss={dictation.dismiss}
    />
    </>
  )
}
