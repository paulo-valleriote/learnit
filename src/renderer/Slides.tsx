import { useState } from 'react'
import { EN_TYPE_LABEL } from '../shared/organized'
import type { SlidePages } from '../shared/api'
import type { SlidesDoc } from '../shared/slides'
import { GenerationPanel, OutdatedNotice, titleOf, useGeneration } from './GenerationPanel'
import { Presenter } from './Presenter'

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
  const [exported, setExported] = useState<string>()
  const doc = gen.state?.doc
  const readable = doc && !doc.broken
  const fileOf = (n: number) => doc?.sources.find((source) => source.n === n)?.file
  const invalid = readable ? doc.slides.filter((slide) => slide.invalid).length : 0
  const shown = readable ? doc.slides.length - invalid : 0

  const present = async () => {
    setExported(undefined)
    setPresenting(await window.learnit.slidePages(subject))
  }
  const exportPdf = async () => {
    setExported(undefined)
    const outcome = await window.learnit.exportSlides(subject)
    if ('saved' in outcome) setExported('PDF saved.')
  }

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
          <button onClick={present}>Present</button>
          <button onClick={exportPdf}>Export PDF</button>
          {exported && <span role="status">{exported}</span>}
          {invalid > 0 && (
            <p className="skipped" role="note">
              {invalid} Invalid {invalid === 1 ? 'slide' : 'slides'} will be skipped in the presentation and the PDF.
            </p>
          )}
        </div>
      )}
      {presenting && <Presenter pages={presenting.pages} onExit={() => setPresenting(undefined)} />}
      {readable && (
        <div className="slides-body">
          <ol className="slide-grid">
            {doc.slides.map((slide, index) => (
              <li key={slide.file} className={slide.invalid ? 'slide invalid' : 'slide'}>
                {slide.svg ? (
                  <img src={picture(slide.svg)} alt={`Slide ${index + 1}: ${slide.titulo}`} />
                ) : (
                  <p className="invalid-card">Invalid slide</p>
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
