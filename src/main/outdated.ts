// Desatualizado (spec, seção 7): compara as Notas da geração com as de agora pelo caminho e pelo hash do conteúdo.
// A data do arquivo não entra, e desfazer a edição volta ao hash salvo, então a marca some sozinha.
import type { NoteChange } from '../shared/organized'

/** Qualquer saída gerada: Versão organizada ou Slides. `sources` é o que a geração usou (ver spec, seção 7). */
export interface GeneratedSources {
  broken?: true
  sources: { file: string; hash?: string }[]
}

interface Note {
  file: string
  hash: string
}

export function changesSince(saved: Note[], now: Note[]): NoteChange[] {
  const changes: NoteChange[] = []
  const left = [...saved]
  const unmatched: Note[] = []
  // Mesmo caminho: igual, ou editada.
  for (const note of now) {
    const index = left.findIndex((item) => item.file === note.file)
    if (index === -1) {
      unmatched.push(note)
      continue
    }
    const [before] = left.splice(index, 1)
    if (before!.hash !== note.hash) changes.push({ kind: 'edited', file: note.file })
  }
  // Caminho novo com o conteúdo de uma Nota que sumiu: renomeada. Sem par, entrou ou saiu.
  for (const note of unmatched) {
    const index = left.findIndex((item) => item.hash === note.hash)
    if (index === -1) {
      changes.push({ kind: 'added', file: note.file })
      continue
    }
    const [before] = left.splice(index, 1)
    changes.push({ kind: 'renamed', file: note.file, from: before!.file })
  }
  for (const note of left) changes.push({ kind: 'removed', file: note.file })
  return changes
}

/**
 * Estado de uma Versão lida do arquivo. `unknown` quando não dá para conferir: arquivo quebrado ou fonte sem hash
 * (versão anterior à #42). Nada disso é apagado nem escondido; só não há comparação.
 */
export function outdatedOf(doc: GeneratedSources, now: Note[]): NoteChange[] | 'unknown' {
  if (doc.broken) return 'unknown'
  const known = doc.sources.every((source): source is { file: string; hash: string } => typeof source.hash === 'string')
  if (!known) return 'unknown'
  return changesSince(
    doc.sources.map((source) => ({ file: source.file, hash: source.hash! })),
    now,
  )
}
