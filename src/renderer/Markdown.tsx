import { memo } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { webLink } from '../shared/links'
import { isTooComplex, isTooLarge } from '../shared/markdown'
import { EN_TYPE_LABEL, type FlagType } from '../shared/organized'

interface Props {
  text: string
  /** Abre o link `http(s)` no navegador, pelo processo principal. */
  onOpen: (url: string) => void
}

// Notas de rodapé do remark-gfm: referência e volta, sempre com esse prefixo de `id`.
const IN_PAGE = '#user-content-'
// Trecho marcado de um Aviso (`#flag-n-tipo`) e fonte que abre a Nota (`#source-n`), da Versão organizada.
const INTERNAL = /^#(flag|source)-(\d+)(?:-([a-z_]+))?$/

// Markdown não confiável: vira elementos React, sem HTML. HTML cru já sai como texto; imagem sai como texto alternativo.
// `memo`: cada render recria os componentes abaixo e, com eles, os links; um link recriado perde o foco do teclado.
export const MarkdownView = memo(function MarkdownView({ text, onOpen }: Props) {
  if (isTooLarge(text)) return <p role="alert">This note is larger than 1 MB.</p>
  if (isTooComplex(text)) return <p role="alert">This note is too complex to show.</p>

  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      components={{
        a: ({ href, children }) => {
          const internal = INTERNAL.exec(href ?? '')
          // A ação é da tela que mostra o documento (ver Organized.tsx): aqui só se marca e não se navega.
          if (internal) {
            const [, kind, number, tipo] = internal
            const type = tipo ? EN_TYPE_LABEL[tipo as FlagType] : undefined
            return (
              <a href={href} className={[kind, tipo].filter(Boolean).join(' ')} onClick={(event) => event.preventDefault()}>
                {children}
                {/* O sublinhado diz o tipo de Aviso a quem vê; o texto escondido diz a quem ouve. */}
                {kind === 'flag' && <span className="sr-only">{` (${type ?? 'Flag'} ${number})`}</span>}
              </a>
            )
          }
          if (href?.startsWith(IN_PAGE)) {
            return (
              <a
                href={href}
                onClick={(event) => {
                  event.preventDefault()
                  document.getElementById(href.slice(1))?.scrollIntoView()
                }}
              >
                {children}
              </a>
            )
          }
          // Só `http(s)` sem usuário ou senha vira link; o endereço normalizado é o mostrado e o aberto.
          const link = webLink(href)
          if (link === undefined) return children
          const prevent = (event: { preventDefault(): void }) => event.preventDefault()
          return (
            <>
              <a
                href={link}
                onClick={(event) => {
                  event.preventDefault()
                  onOpen(link)
                }}
                onAuxClick={prevent}
              >
                {children}
              </a>
              {String(children) === link ? null : ` (${link})`}
            </>
          )
        },
        img: ({ alt }) => alt,
      }}
    >
      {text}
    </Markdown>
  )
})
