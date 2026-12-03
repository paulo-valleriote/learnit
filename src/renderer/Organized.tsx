import { useEffect, useRef, useState, type MouseEvent } from 'react'
import type { OrganizeOutcome, OrganizeState } from '../shared/api'
import { EN_TYPE_LABEL, ORGANIZE_MODEL, WORD_LIMIT, type NoteChange } from '../shared/organized'
import { ClaudeStatus } from './ClaudeStatus'
import { MarkdownView } from './Markdown'
import { message } from './message'
import { useClaude } from './useClaude'
import { useOrganizeRun } from './useOrganizeRun'

interface Props {
  subject: string
  /** Avisos em gaveta (larguras de 900 a 1179 px). */
  flagsDrawer: boolean
  /** Abre a Nota de uma fonte (pelo nome do arquivo). */
  onOpenNote: (file: string) => void
}

const openLink = (url: string) => void window.learnit.openLink(url).catch(() => {})

const titleOf = (file: string) => file.replace(/\.md$/i, '')
const changeText = (change: NoteChange) => {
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

/** Número do aviso a partir do link `#flag-n-tipo` ou do elemento de um cartão. */
const flagOf = (href: string | null) => {
  const match = /^#flag-(\d+)/.exec(href ?? '')
  return match ? Number(match[1]) : undefined
}

/** Versão organizada: bloco de geração (com a linha de envio e a privacidade), documento somente leitura e Avisos. */
export function OrganizedView({ subject, flagsDrawer, onOpenNote }: Props) {
  const [state, setState] = useState<OrganizeState>()
  const [outcome, setOutcome] = useState<OrganizeOutcome>()
  const [error, setError] = useState('')
  // Aviso aceso: o trecho e o cartão acendem juntos.
  const [active, setActive] = useState<number>()
  const dialog = useRef<HTMLDialogElement>(null)
  const claude = useClaude()
  const run = useOrganizeRun()
  const busy = run?.subject === subject
  const ready = claude.state?.status === 'ready'

  // Só a resposta do pedido mais novo vale: uma leitura antiga (outro Assunto, ou antes de uma geração) é descartada.
  const ticket = useRef(0)
  const alive = useRef(true)
  const load = () => {
    const mine = ++ticket.current
    window.learnit.getOrganized(subject).then(
      (next) => mine === ticket.current && alive.current && setState(next),
      (reason) => mine === ticket.current && alive.current && setError(message(reason)),
    )
  }

  useEffect(() => {
    alive.current = true
    setOutcome(undefined)
    setError('')
    void load()
    return () => {
      alive.current = false
      ticket.current++
    }
  }, [subject])

  // A geração pode ter terminado com a pessoa em outra tela: quando sai do estado "gerando", relê o arquivo.
  const wasBusy = useRef(false)
  useEffect(() => {
    if (busy) wasBusy.current = true
    else if (wasBusy.current) {
      wasBusy.current = false
      void load()
    }
  }, [busy])

  const generate = () => {
    setError('')
    setActive(undefined)
    setOutcome(undefined)
    window.learnit.organize(subject).then(
      (next) => alive.current && setOutcome(next),
      (reason) => alive.current && setError(message(reason)),
    )
  }

  // Primeira geração: o aviso de privacidade vem antes; confirmado uma vez, vale para as seguintes.
  const organize = () => {
    if (!state?.consented) return dialog.current?.showModal()
    generate()
  }
  const confirm = () => {
    dialog.current?.close()
    setState((current) => current && { ...current, consented: true })
    window.learnit.consentOrganize().then(generate, (reason) => setError(message(reason)))
  }
  const saveAgain = () =>
    window.learnit.saveOrganized().then(() => {
      setError('')
      return load()
    }, (reason) => setError(message(reason)))

  const doc = state?.doc
  const sourceFile = (n: number) => doc?.sources.find((source) => source.n === n)?.file

  // Passar pelo trecho ou pelo cartão acende os dois; clicar numa fonte abre a Nota.
  const onMouseOver = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement
    const card = target.closest<HTMLElement>('[data-flag]')
    if (card) return setActive(Number(card.dataset.flag))
    const anchor = target.closest('a')
    setActive(flagOf(anchor?.getAttribute('href') ?? null))
  }
  const onClick = (event: MouseEvent<HTMLElement>) => {
    const anchor = (event.target as HTMLElement).closest('a')
    const href = anchor?.getAttribute('href') ?? ''
    const source = /^#source-(\d+)$/.exec(href)
    if (source) {
      const file = sourceFile(Number(source[1]))
      if (file) onOpenNote(file)
      return
    }
    // No trecho, com a gaveta de Avisos fechada, ela abre.
    const inDrawer = (event.target as HTMLElement).closest('#flags-drawer')
    if (flagOf(href) && flagsDrawer && !inDrawer) document.getElementById('flags-drawer')?.showPopover()
  }

  const count = state?.notes ?? 0
  const sends = `Sends ${count === 1 ? '1 Note' : `${count} Notes`} from ${subject} to Claude (${ORGANIZE_MODEL}).`
  const seconds = outcome ? `${outcome.seconds.toFixed(1)} s` : ''
  const usage = outcome && [
    outcome.fiveHour !== undefined && `5-hour window ${Math.round(outcome.fiveHour)}%`,
    outcome.sevenDay !== undefined && `7-day window ${Math.round(outcome.sevenDay)}%`,
  ]
  const usageText = usage?.filter(Boolean).join(', ')

  // Bloqueio (spec, seção 8): Nota ilegível ou mais de 12.000 palavras; diz o motivo, sem gerar.
  const blocked = state?.unreadable
    ? `Organize is blocked: "${state.unreadable.title}" cannot be read (${state.unreadable.reason}). Fix it or move it out of this subject.`
    : state && state.words > WORD_LIMIT
      ? `Organize is blocked: this subject has ${state.words.toLocaleString('en-US')} words; the limit is ${WORD_LIMIT.toLocaleString('en-US')}. Split it into more subjects.`
      : ''
  const otherRunning = !!run && !busy
  const alert = error || state?.failure
  // Versão pronta de outro Assunto que a Lixeira não deixou entrar: Organizar fica parado até ela ser salva.
  const otherPending = state?.pendingIn

  return (
    <section className="organized" aria-label="Organized version" onMouseOver={onMouseOver} onClick={onClick}>
      <div className="generate">
        <p className="send">
          {sends}
          {state?.billedByKey && ' Billed to your Anthropic API account.'}
        </p>
        <div className="actions">
          <button className="primary" onClick={organize} disabled={busy || otherRunning || !ready || !!blocked || !!state?.pending || !!otherPending}>
            {busy ? 'Organizing…' : doc ? 'Organize again' : 'Organize'}
          </button>
          {busy && <button onClick={() => void window.learnit.cancelOrganize().catch((reason) => setError(message(reason)))}>Cancel</button>}
          {state?.pending && (
            <button onClick={saveAgain}>Try again</button>
          )}
          {doc && flagsDrawer && (
            <button popoverTarget="flags-drawer">Flags</button>
          )}
        </div>
        {blocked && <p role="alert">{blocked}</p>}
        {otherRunning && <p>Another subject is being organized. Wait for it to finish.</p>}
        {otherPending && <p role="alert">The new version of "{otherPending}" is ready but not saved. Open it and try again.</p>}
        {!ready && claude.state && <ClaudeStatus compact />}
        {outcome && (
          <p className="done">
            Generated with {ORGANIZE_MODEL} in {seconds}.{usageText && ` Usage: ${usageText}.`}
            {outcome.overage && ' This used extra usage, billed to your account.'}
          </p>
        )}
        {alert && <p role="alert">{alert}</p>}
      </div>

      {doc && state?.outdated === 'unknown' && (
        <aside className="outdated" aria-label="Can't check">
          <p>
            <strong>Can't check whether this version is current.</strong> It was saved without the Notes' fingerprints, or its
            file is damaged. Organize again to update it.
          </p>
        </aside>
      )}
      {doc && Array.isArray(state?.outdated) && state.outdated.length > 0 && (
        <aside className="outdated" aria-label="Outdated">
          <p>
            <strong>Outdated.</strong> The Notes changed after this version was organized. Organize again to update it.
          </p>
          <ul>
            {state.outdated.map((change) => (
              <li key={`${change.kind}-${change.file}`}>{changeText(change)}</li>
            ))}
          </ul>
        </aside>
      )}

      {doc ? (
        <div className="organized-body">
          <div className="document">
            <MarkdownView text={doc.body} onOpen={openLink} active={active} />
          </div>
          <aside
            id="flags-drawer"
            className={flagsDrawer ? 'flags drawer' : 'flags'}
            popover={flagsDrawer ? 'auto' : undefined}
            aria-label="Flags"
          >
            <h2>Flags</h2>
            {doc.flags.length === 0 && <p>No flags.</p>}
            <ol>
              {doc.flags.map((flag) => (
                <li
                  key={flag.n}
                  data-flag={flag.n}
                  className={[flag.tipo, flag.n === active ? 'on' : ''].filter(Boolean).join(' ')}
                >
                  <strong>
                    {flag.n}. {flag.tipo ? EN_TYPE_LABEL[flag.tipo] : 'Flag'}
                  </strong>
                  <MarkdownView text={flag.markdown} onOpen={openLink} active={active} />
                </li>
              ))}
            </ol>
          </aside>
        </div>
      ) : (
        state && <p className="empty">Not organized yet.</p>
      )}

      <dialog ref={dialog} aria-labelledby="organize-privacy-title">
        <h1 id="organize-privacy-title">Send notes to Anthropic?</h1>
        <p>
          Organize sends the {count === 1 ? '1 Note' : `${count} Notes`} of {subject}, with titles and dates, to Anthropic
          through your Claude Code account. Training and retention depend on your setting at
          claude.ai/settings/data-privacy-controls, which learn it cannot see: 5 years if training is on, 30 days if it is
          off. With an API key or another API provider, that provider's terms apply and the call is billed to your API
          account.
        </p>
        <form method="dialog" onSubmit={(event) => event.preventDefault()}>
          <button type="button" autoFocus onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="button" className="primary" onClick={confirm}>
            Send to Claude
          </button>
        </form>
      </dialog>
    </section>
  )
}
