import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { isWebLink } from '../shared/links'
import { isTooComplex, isTooLarge } from '../shared/markdown'

interface Props {
  text: string
  /** Abre o link `http(s)` no navegador, pelo processo principal. */
  onOpen: (url: string) => void
}

// Markdown não confiável: vira elementos React, sem HTML. HTML cru já sai como texto; imagem sai como texto alternativo.
export function MarkdownView({ text, onOpen }: Props) {
  if (isTooLarge(text)) return <p role="alert">This note is larger than 1 MB.</p>
  if (isTooComplex(text)) return <p role="alert">This note is too complex to show.</p>

  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      components={{
        // Só `http(s)` vira link; o endereço aparece ao lado do texto do link, antes do clique.
        a: ({ href, children }) =>
          isWebLink(href) ? (
            <>
              <a
                href={href}
                onClick={(event) => {
                  event.preventDefault()
                  onOpen(href)
                }}
              >
                {children}
              </a>
              {String(children) === href ? null : ` (${href})`}
            </>
          ) : (
            children
          ),
        img: ({ alt }) => alt,
      }}
    >
      {text}
    </Markdown>
  )
}
