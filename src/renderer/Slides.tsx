import { useState } from 'react'
import { EN_TYPE_LABEL } from '../shared/organized'
import type { SlidePages } from '../shared/api'
import type { SlidesDoc } from '../shared/slides'
import { GenerationPanel, OutdatedNotice, titleOf, useGeneration } from './GenerationPanel'
import { Presenter } from './Presenter'
import { slideText } from './slideText'

interface Props {
  subject: string
  /** Abre a Nota de uma fonte (pelo nome do arquivo). */
  onOpenNote: (file: string) => void
}

// O SVG entra como imagem (spec, seção 10): `data:` em `<img>`, nunca inline nem como documento.
const picture = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

const TYPE_NAME = { capa: 'Cover', topicos: 'Topics', revisao: 'Review', diagrama: 'Diagram' } as const

/** Notas citadas, cada uma um botão que abre a Nota; separadas por vírgula. Número sem Nota no Assunto não aparece. */
function NoteLinks({ numbers, fileOf, onOpen }: { numbers: number[]; fileOf: (n: number) => string | undefined; onOpen: (file: string) => void }) {
  const files = numbers.map((n) => ({ n, file: fileOf(n) })).filter((item): item is { n: number; file: string } => item.file !== undefined)
  return (
    <>
      {files.map(({ n, file }, index) => (
        <span key={n}>
          {index > 0 && ', '}
          <button className="link" onClick={() => onOpen(file)}>
            {titleOf(file)}
          </button>
        </span>
      ))}
    </>
  )
}

/** Slides: bloco de geração, apresentação e PDF, miniaturas com fontes e a lista de Avisos (só na tela). Só leitura. */
export function SlidesView({ subject, onOpenNote }: Props) {
  const gen = useGeneration<SlidesDoc>('slides', subject)
  const [presenting, setPresenting] = useState<SlidePages>()
  // Um por vez: Apresentar e Exportar ficam desligados enquanto o outro trabalha.
  const [busy, setBusy] = useState<'present' | 'export'>()
  const [notice, setNotice] = useState<{ kind: 'status' | 'error'; text: string }>()
  const doc = gen.state?.doc
  const readable = doc && !doc.broken
  const fileOf = (n: number) => doc?.sources.find((source) => source.n === n)?.file
  const invalid = readable ? doc.slides.filter((slide) => slide.invalid).length : 0
  const shown = readable ? doc.slides.length - invalid : 0

  const present = async () => {
    if (busy) return
    setBusy('present')
    setNotice(undefined)
    try {
      const pages = await window.learnit.slidePages(subject)
      if (pages.pages.length === 0) setNotice({ kind: 'error', text: 'There are no slides to present.' })
      else setPresenting(pages)
    } catch {
      setNotice({ kind: 'error', text: "Couldn't prepare the slides for presentation." })
    } finally {
      setBusy(undefined)
    }
  }
  const exportPdf = async () => {
    if (busy) return
    setBusy('export')
    setNotice(undefined)
    try {
      const outcome = await window.learnit.exportSlides(subject)
      if ('saved' in outcome) setNotice({ kind: 'status', text: 'PDF saved.' })
    } catch {
      setNotice({ kind: 'error', text: "Couldn't save the PDF. Try again." })
    } finally {
      setBusy(undefined)
    }
  }
  const failedToPresent = () => setNotice({ kind: 'error', text: "Couldn't enter full screen, so the presentation didn't start." })

  return (
    <section className="slides" aria-label="Slides">
      <GenerationPanel gen={gen} subject={subject} />
      <OutdatedNotice gen={gen} />
      {doc?.broken && (
        <aside className="outdated" aria-label="Unreadable">
          <p>
            <strong>These slides can't be read.</strong> Their file is damaged or missing. Generate again to replace them.
          </p>
        </aside>
      )}
      {readable && doc.recusa && <p className="omitted">Part omitted by content policy: {doc.recusa}</p>}
      {readable && shown > 0 && (
        <div className="slides-actions">
          <button onClick={present} disabled={busy !== undefined}>
            Present
          </button>
          <button onClick={exportPdf} disabled={busy !== undefined}>
            Export PDF
          </button>
          {notice && <span role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</span>}
          {invalid > 0 && (
            <p className="skipped" role="note">
              {invalid} Invalid {invalid === 1 ? 'slide' : 'slides'} will be skipped in the presentation and the PDF.
            </p>
          )}
        </div>
      )}
      {presenting && (
        <Presenter pages={presenting.pages} onExit={() => setPresenting(undefined)} onError={failedToPresent} />
      )}
      {readable && (
        <div className="slides-body">
          <ol className="slide-grid">
            {doc.slides.map((slide, index) => (
              <li key={slide.file} className={slide.invalid ? 'slide invalid' : 'slide'}>
                {slide.svg ? (
                  <img
                    src={picture(slide.svg)}
                    alt={`Slide ${index + 1}: ${slide.titulo}`}
                    aria-describedby={`slide-text-${index}`}
                  />
                ) : (
                  <p className="invalid-card">Invalid slide</p>
                )}
                {slide.svg && (
                  <p id={`slide-text-${index}`} className="sr-only">
                    {slideText(slide.svg)}
                  </p>
                )}
                <p className="caption">
                  {index + 1}. {TYPE_NAME[slide.tipo]}: {slide.titulo}
                </p>
                {slide.fontes.some((n) => fileOf(n)) && (
                  <p className="sources">
                    Sources: <NoteLinks numbers={slide.fontes} fileOf={fileOf} onOpen={onOpenNote} />
                  </p>
                )}
              </li>
            ))}
          </ol>
          <aside className="flags" aria-label="Flags">
            <h2>Flags</h2>
            {doc.flags.length === 0 && <p>No flags.</p>}
            <ol>
              {doc.flags.map((flag, index) => (
                <li key={index} className={flag.tipo}>
                  <strong>
                    {index + 1}. {EN_TYPE_LABEL[flag.tipo]}
                  </strong>{' '}
                  <NoteLinks numbers={flag.notas} fileOf={fileOf} onOpen={onOpenNote} />
                </li>
              ))}
            </ol>
          </aside>
        </div>
      )}
      {gen.state && !doc && <p className="empty">No slides yet.</p>}
    </section>
  )
}
