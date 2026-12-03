import { useEffect, useRef, useState, type MouseEvent } from 'react'
import type { OrganizeOutcome, OrganizeState } from '../shared/api'
import { EN_TYPE_LABEL, ORGANIZE_MODEL } from '../shared/organized'
import { ClaudeStatus } from './ClaudeStatus'
import { MarkdownView } from './Markdown'
import { message } from './message'
import { useClaude } from './useClaude'

interface Props {
  subject: string
  /** Avisos em gaveta (larguras de 900 a 1179 px). */
  flagsDrawer: boolean
  /** Abre a Nota de uma fonte (pelo nome do arquivo). */
  onOpenNote: (file: string) => void
}

const openLink = (url: string) => void window.learnit.openLink(url).catch(() => {})

/** Número do aviso a partir do link `#flag-n-tipo` ou do elemento de um cartão. */
const flagOf = (href: string | null) => {
  const match = /^#flag-(\d+)/.exec(href ?? '')
  return match ? Number(match[1]) : undefined
}

/** Versão organizada: bloco de geração (com a linha de envio e a privacidade), documento somente leitura e Avisos. */
export function OrganizedView({ subject, flagsDrawer, onOpenNote }: Props) {
  const [state, setState] = useState<OrganizeState>()
  const [outcome, setOutcome] = useState<OrganizeOutcome>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Aviso aceso: o trecho e o cartão acendem juntos.
  const [active, setActive] = useState<number>()
  const dialog = useRef<HTMLDialogElement>(null)
  const claude = useClaude()
  const ready = claude.state?.status === 'ready'

  useEffect(() => {
    setOutcome(undefined)
    setError('')
    window.learnit.getOrganized(subject).then(setState, (reason) => setError(message(reason)))
  }, [subject])

  const generate = () => {
    setBusy(true)
    setError('')
    setActive(undefined)
    window.learnit
      .organize(subject)
      .then((result) => {
        setOutcome(result)
        setState((current) => current && { ...current, doc: result.doc })
      })
      .catch((reason) => setError(message(reason)))
      .finally(() => setBusy(false))
  }

  // Primeira geração: o aviso de privacidade vem antes; confirmado uma vez, vale para as seguintes.
  const organize = () => {
    if (!state?.consented) return dialog.current?.showModal()
    generate()
  }
  const confirm = () => {
    dialog.current?.close()
    setState((current) => current && { ...current, consented: true })
    window.learnit
      .consentOrganize()
      .then(generate)
      .catch((reason) => setError(message(reason)))
  }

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

  return (
    <section className="organized" aria-label="Organized version" onMouseOver={onMouseOver} onClick={onClick}>
      <div className="generate">
        <p className="send">
          {sends}
          {state?.billedByKey && ' Billed to your Anthropic API account.'}
        </p>
        <div className="actions">
          <button className="primary" onClick={organize} disabled={busy || !ready}>
            {busy ? 'Organizing…' : doc ? 'Organize again' : 'Organize'}
          </button>
          {doc && flagsDrawer && (
            <button popoverTarget="flags-drawer">Flags</button>
          )}
        </div>
        {!ready && claude.state && <ClaudeStatus compact />}
        {outcome && (
          <p className="done">
            Generated with {ORGANIZE_MODEL} in {seconds}.{usageText && ` Usage: ${usageText}.`}
            {outcome.overage && ' This used extra usage, billed to your account.'}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
      </div>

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
