// Slides compartilhados entre o processo principal (gera e lê) e a interface (mostra). Spec, seção 9.
import type { FlagType } from './organized'

/** Teto de palavras do Assunto para gerar Slides (spec, seção 9). */
export const SLIDES_WORD_LIMIT = 5_000
/** Capa + 12 explicativos + 4 de revisão (spec, seção 9). */
export const SLIDES_MAX = 17
export const SLIDES_MAX_EXPLAIN = 12
export const SLIDES_MAX_REVIEW = 4
/** Avisos no conjunto: o mesmo teto da Versão organizada. */
export const SLIDES_MAX_FLAGS = 20
/** Repetições de um slide inválido (spec, seção 9). */
export const SLIDE_RETRIES = 2

export type SlideType = 'capa' | 'topicos' | 'revisao' | 'diagrama'
export const SLIDE_TYPES: SlideType[] = ['capa', 'topicos', 'revisao', 'diagrama']

/** Slide como a interface vê: `svg` só quando o arquivo passou na lista de permissões. */
export interface SlideInfo {
  /** Arquivo em `_generated/Slides/` (ex.: `01.svg`). */
  file: string
  tipo: SlideType
  titulo: string
  revisao: boolean
  fontes: number[]
  /** Texto do slide (resposta, nos de revisão): a página só com a pergunta é desenhada a partir dele. */
  texto: string
  svg?: string
  /** Slide que não passou (spec, seção 9): aparece como "Invalid slide" na posição. */
  invalid?: true
}

export interface SlideFlag {
  tipo: FlagType
  notas: number[]
}

/** Conjunto lido do disco. Tudo é não confiável: `broken` quando `slides.json` não serve. */
export interface SlidesDoc {
  generated?: string
  model?: string
  /** Idioma das Notas, para os rótulos desenhados pelo código; ausente em conjuntos antigos. */
  idioma?: string
  sources: { n: number; file: string; hash?: string }[]
  slides: SlideInfo[]
  flags: SlideFlag[]
  /** Parte omitida pela política de conteúdo, se houve. */
  recusa?: string
  broken?: true
}

// Rótulos desenhados no SVG, no idioma das Notas (inglês para os demais).
const LABELS = {
  en: { review: 'REVIEW', invalid: 'Invalid slide' },
  pt: { review: 'REVISÃO', invalid: 'Invalid slide' },
} as const

export function slideLabelsFor(idioma: string) {
  return idioma.toLowerCase().startsWith('pt') ? LABELS.pt : LABELS.en
}

/** Paleta fixa dos slides desenhados pelo código (e a que o prompt pede para o diagrama). */
export const SLIDE_PALETTE = {
  background: '#f3f6fc',
  panel: '#dfe7fa',
  text: '#1b2541',
  secondary: '#4a5570',
  accent: '#2a44bc',
} as const
