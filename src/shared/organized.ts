// Versão organizada compartilhada entre o processo principal (grava e lê o arquivo) e a interface (mostra).

/** Modelo único da v1 (spec, seção 7). */
export const ORGANIZE_MODEL = 'claude-sonnet-5-5'

/** Teto de palavras do Assunto para Organizar (spec, seção 8). */
export const WORD_LIMIT = 12_000

export type FlagType = 'possivel_erro' | 'contradicao' | 'lacuna'

export interface OrganizedFlag {
  n: number
  tipo?: FlagType
  /** Explicação, Notas envolvidas e trechos, em Markdown, como está no arquivo. */
  markdown: string
}

/** O que mudou numa Nota desde a geração (spec, seção 7). `from` é o caminho antigo, em renomeação. */
export interface NoteChange {
  kind: 'added' | 'edited' | 'renamed' | 'removed'
  file: string
  from?: string
}

/** Versão organizada lida do arquivo. Tudo é não confiável: `broken` marca o que não pôde ser conferido. */
export interface OrganizedDoc {
  generated?: string
  model?: string
  /** Notas usadas, pelo número que o texto cita; `hash` é o do conteúdo na geração (ausente em versões anteriores à #42). */
  sources: { n: number; file: string; hash?: string }[]
  body: string
  flags: OrganizedFlag[]
  broken?: true
}

const LABELS = {
  en: {
    sources: 'Sources',
    notes: 'Notes',
    flags: 'Flags',
    types: { possivel_erro: 'Possible error', contradicao: 'Contradiction', lacuna: 'Gap' },
  },
  pt: {
    sources: 'Fontes',
    notes: 'Notas',
    flags: 'Avisos',
    types: { possivel_erro: 'Possível erro', contradicao: 'Contradição', lacuna: 'Lacuna' },
  },
} as const

/** Rótulos no idioma predominante das Notas (spec, seção 7); inglês para os demais. */
export function labelsFor(idioma: string) {
  return idioma.toLowerCase().startsWith('pt') ? LABELS.pt : LABELS.en
}

/** Títulos da seção de Avisos nos dois idiomas, para ler o arquivo de volta. */
export const FLAG_HEADINGS = [LABELS.en.flags, LABELS.pt.flags]

/** Tipo a partir do rótulo impresso no arquivo, em qualquer dos dois idiomas. */
export function flagType(label: string): FlagType | undefined {
  for (const set of [LABELS.en.types, LABELS.pt.types]) {
    const found = (Object.keys(set) as FlagType[]).find((key) => set[key] === label)
    if (found) return found
  }
  return undefined
}

export const EN_TYPE_LABEL = LABELS.en.types
