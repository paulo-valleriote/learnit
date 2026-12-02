import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { webLink } from '../shared/links'
import { isTooComplex, isTooLarge } from '../shared/markdown'

interface Props {
  text: string
  /** Abre o link `http(s)` no navegador, pelo processo principal. */
  onOpen: (url: string) => void
}

// Notas de rodapé do remark-gfm: referência e volta, sempre com esse prefixo de `id`.
const IN_PAGE = '#user-content-'

// Markdown não confiável: vira elementos React, sem HTML. HTML cru já sai como texto; imagem sai como texto alternativo.
export function MarkdownView({ text, onOpen }: Props) {
  if (isTooLarge(text)) return <p role="alert">This note is larger than 1 MB.</p>
  if (isTooComplex(text)) return <p role="alert">This note is too complex to show.</p>

  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      components={{
        a: ({ href, children }) => {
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
}
