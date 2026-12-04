import { useLayoutEffect, useRef, useState } from 'react'
import type { NoteInfo } from '../shared/api'
import { insertSegment, type Range } from '../shared/insert'
import { externalChange, isGoneError } from './external'
import { message } from './message'

const SAVE_AFTER = 1000
const RETRY_AFTER = 2000

export interface EditorHandle {
  /** Grava o que estiver pendente; devolve `false` se algo ficou sem salvar. */
  flush: () => boolean
  /** Ao deixar a Nota: descarta a recém-criada sem texto e devolve o arquivo descartado. */
  abandon: () => string | undefined
  /** Há texto que não foi gravado no arquivo. */
  pending: () => boolean
  /** Texto atual da Nota, gravado ou não. */
  text: () => string
  /** Confere o arquivo depois de uma mudança por fora. */
  sync: () => Promise<void>
  /** Põe um trecho ditado: em `range` (só o primeiro trecho traz a seleção) ou no cursor. */
  insert: (piece: string, paragraph: boolean, range?: Range) => void
  /** Desfaz o último trecho ditado, se o texto ainda é o que ele deixou. */
  undoDictation: () => boolean
  /** Seleção atual do campo de texto. */
  selection: () => Range
}

export const NO_EDITOR: EditorHandle = {
  flush: () => true,
  abandon: () => undefined,
  pending: () => false,
  text: () => '',
  sync: async () => {},
  insert: () => {},
  undoDictation: () => false,
  selection: () => ({ start: 0, end: 0 }),
}

interface Props {
  subject: string
  note: NoteInfo
  body: string
  /** Criada agora: ganha o foco e, sem texto, não sobrevive a ser deixada. */
  fresh: boolean
  /** Com ditado em andamento nesta Nota: mostra a marca onde o próximo trecho entra. */
  marking: boolean
  handle: { current: EditorHandle }
  onRenamed: (from: string, to: string) => void
  /** Gravou o texto no disco (a Versão organizada pode ter ficado desatualizada). */
  onSaved?: (file: string, text: string) => void
  /** O arquivo sumiu por fora e não havia nada pendente. */
  onGone: () => void
}

export function NoteEditor({ subject, note, body, fresh, marking, handle, onRenamed, onSaved, onGone }: Props) {
  const [text, setText] = useState(body)
  const [title, setTitle] = useState(note.title)
  const [error, setError] = useState('')
  const [unsaved, setUnsaved] = useState('')
  const [notice, setNotice] = useState('')
  const file = useRef(note.file)
  const latest = useRef(body)
  const saved = useRef(body)
  // Conta cada troca de texto gravado: uma leitura feita antes de uma gravação não vale mais.
  const writes = useRef(0)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const timer = useRef<number>(undefined)
  const disposable = useRef(fresh && !body.trim())
  const area = useRef<HTMLTextAreaElement>(null)
  // Cursor a aplicar depois da renderização do trecho ditado.
  const caret = useRef<number>(undefined)
  const [mark, setMark] = useState<{ top: number; left: number; height: number }>()
  // Trechos ditados nesta Nota, do mais antigo ao mais novo: `before` é o texto antes do trecho.
  const dictated = useRef<{ before: string; after: string; start: number }[]>([])
  // Posição do cursor perdida (Nota recarregada por fora, ou acabou de abrir): o próximo trecho sem intervalo entra no fim.
  const lost = useRef(true)

  const save = (): boolean => {
    window.clearTimeout(timer.current)
    if (latest.current === saved.current) return true
    const result = window.learnit.saveNote(subject, file.current, latest.current, saved.current)
    if (!result.ok) {
      setUnsaved(result.error)
      // Enquanto o texto não entrar no disco, tenta de novo sozinho.
      timer.current = window.setTimeout(save, RETRY_AFTER)
      return false
    }
    if (result.value !== 'saved') {
      // Mudou por fora ou sumiu: a conferência leva o texto para `(conflict)`.
      void sync()
      return false
    }
    saved.current = latest.current
    writes.current++
    setUnsaved('')
    onSaved?.(file.current, latest.current)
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
  const check = async () => {
    const from = file.current
    const at = writes.current
    let disk: string | undefined
    try {
      disk = await window.learnit.readNote(subject, from)
    } catch (reason) {
      // Travada ou só na nuvem: não é sumiço; a próxima mudança confere de novo.
      if (!isGoneError(message(reason))) return
      disk = undefined
    }
    // Gravou enquanto lia: o que foi lido pode estar velho.
    if (writes.current !== at) return check()
    const change = externalChange(disk, saved.current, latest.current !== saved.current)
    if (change === 'keep') return
    if (change === 'gone') return onGone()
    if (change === 'reload') {
      setText(disk!)
      latest.current = saved.current = disk!
      writes.current++
      lost.current = true
      return
    }
    const body = latest.current
    const name = await window.learnit.conflictNote(subject, from.slice(0, -3), note.created, body)
    file.current = name
    titleRef.current = name.slice(0, -3)
    setTitle(titleRef.current)
    saved.current = body
    writes.current++
    setUnsaved('')
    setNotice(`The note changed outside learn it. Your text was saved as ${name}.`)
    onRenamed(from, name)
    if (latest.current !== saved.current) timer.current = window.setTimeout(save, SAVE_AFTER)
  }

  // Uma conferência de cada vez: duas juntas podiam gravar ou recarregar fora de ordem.
  const sync = () => {
    queue.current = queue.current.then(check).catch((reason) => setUnsaved(message(reason)))
    return queue.current
  }

  const apply = (value: string, at: number) => {
    latest.current = value
    setText(value)
    if (value.trim()) disposable.current = false
    setNotice('')
    caret.current = at
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(save, SAVE_AFTER)
  }

  const insert = (piece: string, paragraph: boolean, range?: Range) => {
    const current = latest.current
    const cursor = lost.current ? { start: current.length, end: current.length } : undefined
    const at = range ?? cursor ?? { start: area.current?.selectionStart ?? current.length, end: area.current?.selectionEnd ?? current.length }
    const done = insertSegment(current, at, piece, paragraph)
    if (!done) return
    lost.current = false
    dictated.current.push({ before: current, after: done.value, start: at.start })
    apply(done.value, done.caret)
  }

  const undoDictation = () => {
    const last = dictated.current.at(-1)
    if (!last || latest.current !== last.after) return false
    dictated.current.pop()
    apply(last.before, last.start)
    return true
  }

  // Marca do cursor: um espelho invisível do texto mede onde o cursor cai, sem mexer no layout do campo.
  const measure = () => {
    const el = area.current
    if (!el || !marking) return setMark(undefined)
    const style = getComputedStyle(el)
    const mirror = document.createElement('div')
    for (const prop of ['font', 'letter-spacing', 'line-height', 'padding', 'border-width', 'text-indent', 'tab-size', 'box-sizing'])
      mirror.style.setProperty(prop, style.getPropertyValue(prop))
    Object.assign(mirror.style, {
      position: 'absolute',
      visibility: 'hidden',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'break-word',
      top: '0',
      left: '0',
      width: `${el.offsetWidth}px`,
    })
    mirror.textContent = el.value.slice(0, el.selectionEnd)
    const marker = document.createElement('span')
    marker.textContent = '\u200b'
    mirror.appendChild(marker)
    document.body.appendChild(mirror)
    const next = {
      top: marker.offsetTop - el.scrollTop,
      left: marker.offsetLeft - el.scrollLeft,
      height: parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.65,
    }
    mirror.remove()
    // Compara o valor: nova referência a cada medida faria o efeito rodar sem parar.
    setMark((current) =>
      current && current.top === next.top && current.left === next.left && current.height === next.height ? current : next,
    )
  }

  // Em efeito, não na renderização: a limpeza do editor anterior roda antes deste.
  useLayoutEffect(() => {
    handle.current = {
      flush: () => save() && rename(),
      abandon,
      pending: () => latest.current !== saved.current,
      text: () => latest.current,
      sync,
      insert,
      undoDictation,
      selection: () => ({ start: area.current?.selectionStart ?? 0, end: area.current?.selectionEnd ?? 0 }),
    }
    if (caret.current !== undefined && area.current) {
      area.current.setSelectionRange(caret.current, caret.current)
      caret.current = undefined
    }
    measure()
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
      <div className="note-field">
      <textarea
        ref={area}
        aria-label="Note text"
        placeholder="Write here, or press Ctrl+D to dictate."
        value={text}
        autoFocus={fresh}
        onChange={(event) => type(event.target.value)}
        onBlur={() => save()}
        onSelect={measure}
        onScroll={measure}
        onKeyDown={(event) => {
          // Ctrl+Z desfaz um trecho ditado; sem trecho desfazível, o desfazer do campo segue.
          if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z' && undoDictation())
            event.preventDefault()
        }}
      />
      {mark && (
        <span
          className="insert-mark"
          aria-hidden="true"
          style={{ transform: `translate(${mark.left}px, ${mark.top}px)`, height: mark.height }}
        />
      )}
      </div>
    </article>
  )
}
