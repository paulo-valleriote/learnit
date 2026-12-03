import { useEffect, useRef, useState } from 'react'

interface Props {
  /** Páginas já conferidas pelo processo principal; slides inválidos não chegam aqui. */
  pages: string[]
  onExit: () => void
}

// O SVG entra como imagem (spec, seção 10), igual às miniaturas.
const picture = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

const FORWARD = ['ArrowRight', 'ArrowDown', 'PageDown', ' ']
const BACK = ['ArrowLeft', 'ArrowUp', 'PageUp']

/** Apresentação em tela cheia (spec, seção 9): setas, espaço ou clique avançam; `Esc` sai. Sem notas nem cronômetro. */
export function Presenter({ pages, onExit }: Props) {
  const [index, setIndex] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const last = pages.length - 1

  useEffect(() => {
    root.current?.focus()
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') return onExit()
      if (FORWARD.includes(event.key)) {
        event.preventDefault()
        setIndex((i) => Math.min(i + 1, last))
      } else if (BACK.includes(event.key)) {
        event.preventDefault()
        setIndex((i) => Math.max(i - 1, 0))
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [last, onExit])

  return (
    <div
      ref={root}
      className="presenter"
      role="dialog"
      aria-label="Slideshow"
      tabIndex={-1}
      onClick={() => setIndex((i) => Math.min(i + 1, last))}
    >
      <img src={picture(pages[index]!)} alt={`Slide ${index + 1} of ${pages.length}`} />
    </div>
  )
}
