import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { GeneratedState, OrganizeOutcome, SlidesOutcome } from '../shared/api'
import { ORGANIZE_MODEL, WORD_LIMIT, type NoteChange } from '../shared/organized'
import { SLIDES_WORD_LIMIT } from '../shared/slides'
import { ClaudeStatus } from './ClaudeStatus'
import { message } from './message'
import { useClaude } from './useClaude'
import { useOrganizeRun } from './useOrganizeRun'

export type GenerationKind = 'organize' | 'slides'

/** Textos de cada geração: Versão organizada e Slides usam o mesmo bloco e mudam só as palavras. */
const WORDS = {
  organize: {
    generate: 'Organize',
    again: 'Organize again',
    busy: 'Organizing…',
    blocked: 'Organize',
    limit: WORD_LIMIT,
    empty: 'Not organized yet.',
    privacyNoun: 'Notes',
    outdated: ['Outdated.', 'The Notes changed after this version was organized. Organize again to update it.'],
    cantCheck: ["Can't check whether this version is current.", "It was saved without the Notes' fingerprints, or its file is damaged. Organize again to update it."],
  },
  slides: {
    generate: 'Generate slides',
    again: 'Generate again',
    busy: 'Generating…',
    blocked: 'Slides',
    limit: SLIDES_WORD_LIMIT,
    empty: 'No slides yet.',
    privacyNoun: 'Notes',
    outdated: ['Outdated.', 'The Notes changed after these slides were generated. Generate again to update them.'],
    cantCheck: ["Can't check whether these slides are current.", "They were saved without the Notes' fingerprints, or their files are damaged. Generate again to update them."],
  },
} as const

/** Leitura, geração e "Try again" de cada tipo; o formato de resposta é o do tipo (ver `GeneratedState`). */
interface Api {
  get(subject: string): Promise<GeneratedState<unknown>>
  run(subject: string): Promise<OrganizeOutcome | SlidesOutcome>
  save(): Promise<void>
}

const API: Record<GenerationKind, Api> = {
  organize: {
    get: (subject: string) => window.learnit.getOrganized(subject),
    run: (subject: string) => window.learnit.organize(subject),
    save: () => window.learnit.saveOrganized(),
  },
  slides: {
    get: (subject: string) => window.learnit.getSlides(subject),
    run: (subject: string) => window.learnit.generateSlides(subject),
    save: () => window.learnit.saveSlides(),
  },
}

export const titleOf = (file: string) => file.replace(/\.md$/i, '')

export const changeText = (change: NoteChange) => {
  switch (change.kind) {
    case 'renamed':
      return `Renamed: ${titleOf(change.from ?? '')} → ${titleOf(change.file)}`
    case 'added':
      return `Added: ${titleOf(change.file)}`
    case 'removed':
      return `Removed: ${titleOf(change.file)}`
    case 'edited':
      return `Edited: ${titleOf(change.file)}`
  }
}

/**
 * Estado e ações de uma geração no Assunto: leitura (só a resposta do pedido mais novo vale), geração com o aviso de
 * privacidade na primeira vez, "Try again" e cancelamento. Igual para a Versão organizada e os Slides.
 */
export function useGeneration<D extends { flags: unknown[] }>(kind: GenerationKind, subject: string) {
  const [state, setState] = useState<GeneratedState<D>>()
  const [outcome, setOutcome] = useState<OrganizeOutcome | SlidesOutcome>()
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const claude = useClaude()
  const run = useOrganizeRun()
  const busy = run?.subject === subject && run.kind === kind
  const ready = claude.state?.status === 'ready'
  const api = API[kind]

  const ticket = useRef(0)
  const alive = useRef(true)
  const load = () => {
    const mine = ++ticket.current
    api.get(subject).then(
      (next) => mine === ticket.current && alive.current && setState(next as GeneratedState<D>),
      (reason) => mine === ticket.current && alive.current && setError(message(reason)),
    )
  }

  useEffect(() => {
    alive.current = true
    setOutcome(undefined)
    setError('')
    setState(undefined)
    void load()
    return () => {
      alive.current = false
      ticket.current++
    }
    // Só troca de Assunto ou de tipo; a releitura depois de uma geração é feita pelo `busy`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, kind])

  // A geração pode ter terminado com a pessoa em outra tela: quando sai do estado "gerando", relê o arquivo.
  const wasBusy = useRef(false)
  useEffect(() => {
    if (busy) wasBusy.current = true
    else if (wasBusy.current) {
      wasBusy.current = false
      void load()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy])

  const generate = () => {
    setError('')
    setOutcome(undefined)
    api.run(subject).then(
      (next) => alive.current && setOutcome(next),
      (reason) => alive.current && setError(message(reason)),
    )
  }
  // Primeira geração: o aviso de privacidade vem antes; confirmado uma vez, vale para as duas.
  const start = () => {
    if (!state?.consented) return dialog.current?.showModal()
    generate()
  }
  const confirm = () => {
    dialog.current?.close()
    setState((current) => current && { ...current, consented: true })
    window.learnit.consentOrganize().then(generate, (reason) => setError(message(reason)))
  }
  const saveAgain = () =>
    api.save().then(
      () => {
        setError('')
        return load()
      },
      (reason) => setError(message(reason)),
    )
  const cancel = () => void window.learnit.cancelOrganize().catch((reason) => setError(message(reason)))

  return {
    kind,
    state,
    outcome,
    error,
    setError,
    dialog,
    busy,
    ready,
    claude,
    otherRunning: !!run && !busy,
    start,
    confirm,
    saveAgain,
    cancel,
    alive,
  }
}

type Gen<D extends { flags: unknown[] }> = ReturnType<typeof useGeneration<D>>

/** Bloco de geração: a linha de envio, os botões, o bloqueio, o resultado e o aviso de privacidade (uma vez). */
export function GenerationPanel<D extends { flags: unknown[] }>({ gen, subject, extra }: { gen: Gen<D>; subject: string; extra?: ReactNode }) {
  const { state, outcome, error, busy, ready, claude, kind } = gen
  const words = WORDS[kind]
  const doc = state?.doc
  const count = state?.notes ?? 0
  const sends = `Sends ${count === 1 ? '1 Note' : `${count} Notes`} from ${subject} to Claude (${ORGANIZE_MODEL}).`
  const usage = outcome && [
    outcome.fiveHour !== undefined && `5-hour window ${Math.round(outcome.fiveHour)}%`,
    outcome.sevenDay !== undefined && `7-day window ${Math.round(outcome.sevenDay)}%`,
  ]
  const usageText = usage?.filter(Boolean).join(', ')

  // Bloqueio: Nota ilegível ou acima do teto de palavras; diz o motivo, sem gerar.
  const blocked = state?.unreadable
    ? `${words.blocked} is blocked: "${state.unreadable.title}" cannot be read (${state.unreadable.reason}). Fix it or move it out of this subject.`
    : state && state.words > words.limit
      ? `${words.blocked} is blocked: this subject has ${state.words.toLocaleString('en-US')} words; the limit is ${words.limit.toLocaleString('en-US')}. Split it into more subjects.`
      : ''
  const alert = error || state?.failure
  const otherPending = state?.pendingIn

  return (
    <>
      <div className="generate">
        <p className="send">
          {sends}
          {state?.billedByKey && ' Billed to your Anthropic API account.'}
        </p>
        <div className="actions">
          <button
            className="primary"
            onClick={gen.start}
            disabled={busy || gen.otherRunning || !ready || !!blocked || !!state?.pending || !!otherPending}
          >
            {busy ? words.busy : doc ? words.again : words.generate}
          </button>
          {busy && <button onClick={gen.cancel}>Cancel</button>}
          {state?.pending && <button onClick={gen.saveAgain}>Try again</button>}
          {extra}
        </div>
        {blocked && <p role="alert">{blocked}</p>}
        {gen.otherRunning && <p>Another subject is being generated. Wait for it to finish.</p>}
        {otherPending && <p role="alert">The new version of "{otherPending}" is ready but not saved. Open it and try again.</p>}
        {!ready && claude.state && <ClaudeStatus compact />}
        {outcome && (
          <p className="done">
            Generated with {ORGANIZE_MODEL} in {outcome.seconds.toFixed(1)} s.{usageText && ` Usage: ${usageText}.`}
            {outcome.overage && ' This used extra usage, billed to your account.'}
          </p>
        )}
        {alert && <p role="alert">{alert}</p>}
      </div>

      <dialog ref={gen.dialog} aria-labelledby="generate-privacy-title">
        <h1 id="generate-privacy-title">Send notes to Anthropic?</h1>
        <p>
          The {count === 1 ? '1 Note' : `${count} Notes`} of {subject}, with titles and dates, go to Anthropic through your
          Claude Code account. Training and retention depend on your setting at claude.ai/settings/data-privacy-controls, which
          learn it cannot see: 5 years if training is on, 30 days if it is off. With an API key or another API provider, that
          provider's terms apply and the call is billed to your API account.
        </p>
        <form method="dialog" onSubmit={(event) => event.preventDefault()}>
          <button type="button" autoFocus onClick={() => gen.dialog.current?.close()}>
            Cancel
          </button>
          <button type="button" className="primary" onClick={gen.confirm}>
            Send to Claude
          </button>
        </form>
      </dialog>
    </>
  )
}

/** Desatualizado ou não conferível (spec, seção 7): o texto muda por tipo; a lista de mudanças é a mesma. */
export function OutdatedNotice<D extends { flags: unknown[] }>({ gen }: { gen: Gen<D> }) {
  const { state, kind } = gen
  if (!state?.doc) return null
  if (state.outdated === 'unknown') {
    return (
      <aside className="outdated" aria-label="Can't check">
        <p>
          <strong>{WORDS[kind].cantCheck[0]}</strong> {WORDS[kind].cantCheck[1]}
        </p>
      </aside>
    )
  }
  if (!Array.isArray(state.outdated) || state.outdated.length === 0) return null
  return (
    <aside className="outdated" aria-label="Outdated">
      <p>
        <strong>{WORDS[kind].outdated[0]}</strong> {WORDS[kind].outdated[1]}
      </p>
      <ul>
        {state.outdated.map((change) => (
          <li key={`${change.kind}-${change.file}`}>{changeText(change)}</li>
        ))}
      </ul>
    </aside>
  )
}
