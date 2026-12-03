// Geração de Slides (spec, seção 9): confere a saída do conjunto e refaz, só por slide, os diagramas que a lista de
// permissões recusa (até `SLIDE_RETRIES` vezes). O que persiste fica sem SVG, e vira "Invalid slide" na montagem.
import { checkSvg } from './svg-safe'
import { checkSlides, drawSlide, slideRedoInput, type SlideResult, type SlidesResult } from './slides'
import { generationChecked } from './organize-run'
import { OrganizeError, type OrganizeCall } from './organize-call'
import { SLIDE_RETRIES } from '../shared/slides'
import type { NoteText } from './organize'

export interface ProducedSlide {
  result: SlideResult
  svg?: string
}

const isSvgAnswer = (value: unknown): value is { svg: string } =>
  typeof value === 'object' && value !== null && typeof (value as { svg?: unknown }).svg === 'string'

/**
 * `call` é a chamada do conjunto (prompt de Slides); `redo(input)` é a chamada de um slide de diagrama. Erros de
 * limite, parada e recusa passam direto, sem repetir.
 */
export async function produceSlides({
  notes,
  subject,
  count,
  call,
  redo,
}: {
  notes?: NoteText[]
  subject?: string
  count: number
  call: () => Promise<OrganizeCall>
  redo: (input: string) => Promise<OrganizeCall>
}): Promise<{ result: SlidesResult; slides: ProducedSlide[]; call: OrganizeCall }> {
  const { result, call: out } = await generationChecked({ check: (value) => checkSlides(value, count), call })
  const slides: ProducedSlide[] = []
  for (const slide of result.slides) {
    if (slide.tipo !== 'diagrama') {
      const svg = drawSlide(slide, result.idioma)
      slides.push({ result: slide, svg: checkSvg(svg).ok ? svg : undefined })
      continue
    }
    let svg: string | undefined
    let reason = checkSvg(slide.svg)
    for (let attempt = 0; attempt < SLIDE_RETRIES && !reason.ok; attempt++) {
      const input = slideRedoInput(subject ?? '', notes ?? [], slide, reason.reason)
      const answer = await redoOnce(redo, input)
      if (answer === undefined) continue
      reason = checkSvg(answer.svg)
    }
    if (reason.ok) svg = reason.svg
    slides.push({ result: slide, svg })
  }
  return { result, slides, call: out }
}

/** Uma repetição: quebrada ou fora do schema vira `undefined` (conta como falha); o resto para a geração. */
async function redoOnce(redo: (input: string) => Promise<OrganizeCall>, input: string): Promise<{ svg: string } | undefined> {
  try {
    const out = await redo(input)
    return isSvgAnswer(out.value) ? out.value : undefined
  } catch (error) {
    if (error instanceof OrganizeError && error.kind === 'broken') return undefined
    throw error
  }
}

