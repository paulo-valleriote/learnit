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
  return { value: head + words + after, caret: head.length + words.length }
}
