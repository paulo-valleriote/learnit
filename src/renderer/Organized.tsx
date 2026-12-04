import { useEffect, useRef, useState, type SyntheticEvent } from 'react'
import { EN_TYPE_LABEL, type OrganizedDoc } from '../shared/organized'
import { GenerationPanel, OutdatedNotice, useGeneration } from './GenerationPanel'
import { MarkdownView } from './Markdown'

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
  const gen = useGeneration<OrganizedDoc>('organize', subject)
  // Aviso aceso: o trecho e o cartão acendem juntos.
  const [active, setActive] = useState<number>()
  const doc = gen.state?.doc
  const section = useRef<HTMLElement>(null)
  // O trecho aceso é marcado direto no DOM: passar o `active` ao Markdown refaria o documento inteiro a cada hover.
  useEffect(() => {
    for (const anchor of section.current?.querySelectorAll('a.flag') ?? [])
      anchor.classList.toggle('on', flagOf(anchor.getAttribute('href')) === active)
  })
  const sourceFile = (n: number) => doc?.sources.find((source) => source.n === n)?.file

  // Passar o mouse ou o foco pelo trecho ou pelo cartão acende os dois; clicar numa fonte abre a Nota.
  const highlight = (event: SyntheticEvent<HTMLElement>) => {
    const target = event.target as HTMLElement
    const card = target.closest<HTMLElement>('[data-flag]')
    if (card) return setActive(Number(card.dataset.flag))
    const anchor = target.closest('a')
    setActive(flagOf(anchor?.getAttribute('href') ?? null))
  }
  const onClick = (event: SyntheticEvent<HTMLElement>) => {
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
    const flag = flagOf(href)
    if (!flag || inDrawer) return
    if (flagsDrawer) document.getElementById('flags-drawer')?.showPopover()
    section.current?.querySelector(`[data-flag="${flag}"]`)?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <section
      ref={section}
      className="organized"
      aria-label="Organized version"
      onMouseOver={highlight}
      onFocus={highlight}
      onClick={onClick}
    >
      <GenerationPanel
        gen={gen}
        subject={subject}
        extra={doc && flagsDrawer ? <button popoverTarget="flags-drawer">Flags</button> : undefined}
      />
      <OutdatedNotice gen={gen} />

      {doc ? (
        <div className="organized-body">
          <div className="document">
            <MarkdownView text={doc.body} onOpen={openLink} />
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
                <li key={flag.n} data-flag={flag.n} className={[flag.tipo, flag.n === active ? 'on' : ''].filter(Boolean).join(' ')}>
                  <strong>
                    {flag.n}. {flag.tipo ? EN_TYPE_LABEL[flag.tipo] : 'Flag'}
                  </strong>
                  <MarkdownView text={flag.markdown} onOpen={openLink} />
                </li>
              ))}
            </ol>
          </aside>
        </div>
      ) : (
        gen.state && <p className="empty">Not organized yet.</p>
      )}
    </section>
  )
}

