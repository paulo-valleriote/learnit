export interface Range {
  start: number
  end: number
}

/**
 * Põe um trecho ditado em `range` (a seleção, ou só o cursor). Quem chama decide o intervalo: só o
 * primeiro trecho substitui a seleção. Parágrafo abre com uma linha em branco antes, se houver texto antes.
 * Devolve o texto novo e onde o cursor fica; `undefined` quando o trecho não tem palavras.
 */
export function insertSegment(
  value: string,
  range: Range,
  piece: string,
  paragraph: boolean,
): { value: string; caret: number } | undefined {
  const words = piece.trim()
  if (!words) return undefined
  const before = value.slice(0, range.start)
  const after = value.slice(range.end)
  let lead = ''
  if (paragraph && before.trim()) lead = '\n\n'
  else if (before && !/\s$/.test(before)) lead = ' '
  const head = (lead ? before.trimEnd() : before) + lead
  return { value: head + spaced(words, after) + after, caret: head.length + words.length }
}

/** Espaço depois do trecho quando o texto seguinte é palavra, para não colar em "Oi.depois". */
function spaced(words: string, after: string): string {
  return after && !/^\s/.test(after) && !/\s$/.test(words) ? words + ' ' : words
}

/** Acrescenta trechos ao fim de um texto gravado (quando a Nota de destino não está na tela). */
export function appendPieces(body: string, pieces: { text: string; paragraph: boolean }[]): string {
  let out = body
  for (const piece of pieces) {
    const words = piece.text.trim()
    if (!words) continue
    const lead = !out.trim() ? '' : piece.paragraph ? '\n\n' : /\s$/.test(out) ? '' : ' '
    out = (lead ? out.trimEnd() + lead : out) + words
  }
  return out
}
