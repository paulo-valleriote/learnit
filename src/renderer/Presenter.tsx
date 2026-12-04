import { useEffect, useRef, useState } from 'react'
import { slideText } from './slideText'

interface Props {
  /** Páginas já conferidas pelo processo principal; slides inválidos não chegam aqui. */
  pages: string[]
  /** Chamado uma vez ao sair (Esc, fim da tela cheia ou falha ao entrar). */
  onExit: () => void
  /** Falha ao entrar em tela cheia: a apresentação não começa. */
  onError: () => void
}

// O SVG entra como imagem (spec, seção 10), igual às miniaturas.
const picture = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

const FORWARD = ['ArrowRight', 'ArrowDown', 'PageDown', ' ']
const BACK = ['ArrowLeft', 'ArrowUp', 'PageUp']

/**
 * Apresentação em tela cheia de verdade (spec, seção 9): `<dialog>` modal, que deixa o resto da janela inerte. Setas,
 * espaço ou clique avançam; `Esc` sai, e sair da tela cheia por fora também fecha. Os atalhos do app não disparam
 * enquanto ela está aberta.
 */
export function Presenter({ pages, onExit, onError }: Props) {
  const [index, setIndex] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  // Os retornos ficam em refs: a tela não reabre nem rouba o foco quando o pai renderiza de novo.
  const exit = useRef(onExit)
  const fail = useRef(onError)
  useEffect(() => {
    exit.current = onExit
    fail.current = onError
  })

  useEffect(() => {
    const element = dialog.current!
    const last = pages.length - 1
    let closed = false
    // Fecha uma vez: sai da tela cheia (se ainda estiver) e avisa o pai, que desmonta esta tela.
    const close = () => {
      if (closed) return
      closed = true
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
      element.close()
      exit.current()
    }
    const onFullscreen = () => {
      if (!document.fullscreenElement) close()
    }
    // Captura na janela: nenhum atalho do app (Ctrl+D etc.) recebe a tecla enquanto a apresentação está aberta.
    const keys = (event: KeyboardEvent) => {
      event.stopPropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
      } else if (FORWARD.includes(event.key)) {
        event.preventDefault()
        setIndex((i) => Math.min(i + 1, last))
      } else if (BACK.includes(event.key)) {
        event.preventDefault()
        setIndex((i) => Math.max(i - 1, 0))
      }
    }
    window.addEventListener('keydown', keys, true)
    document.addEventListener('fullscreenchange', onFullscreen)
    element.showModal()
    element.focus()
    document.documentElement.requestFullscreen().catch(() => {
      if (closed) return
      fail.current()
      close()
    })
    return () => {
      window.removeEventListener('keydown', keys, true)
      document.removeEventListener('fullscreenchange', onFullscreen)
      if (element.open) element.close()
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    }
    // Abre uma vez: as páginas não mudam durante a apresentação.
  }, [])

  const last = pages.length - 1
  // Preenchido depois de montar: região viva que já nasce com texto não é anunciada.
  const [text, setText] = useState('')
  useEffect(() => setText(`Slide ${index + 1} of ${pages.length}. ${slideText(pages[index]!)}`), [index, pages])
  return (
    <dialog
      ref={dialog}
      className="presenter"
      aria-label="Slideshow"
      tabIndex={-1}
      // O cancelamento nativo do dialog fecharia sem sair da tela cheia; o Esc é tratado acima.
      onCancel={(event) => event.preventDefault()}
      onClick={() => setIndex((i) => Math.min(i + 1, last))}
    >
      <img src={picture(pages[index]!)} alt={`Slide ${index + 1} of ${pages.length}`} />
      {/* Anuncia o conteúdo a cada troca de página. */}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {text}
      </p>
    </dialog>
  )
}
