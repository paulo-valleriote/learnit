// Limites do Markdown não confiável (spec, seções 3 e 10). Medidos: colchetes e linhas de tabela crescem em tempo
// quadrático; aninhamento de listas e de citações cresce no custo e, com `>` demais, estoura a pilha.
// Notas comuns (código indentado, listas de topo, links, texto com `|`) ficam abaixo dos limites.
export const MAX_BYTES = 1024 * 1024
const MAX_PREFIX = 40
const MAX_QUOTES = 5_000
const MAX_NESTED_ITEMS = 1_000
const MAX_BRACKETS = 5_000
const MAX_PIPES = 6_000
const PREFIX = /^[ \t>]+/gm
const NESTED_ITEM = /^[ \t]+(?:[-*+]|\d+[.)])[ \t]/gm
// Linha de separação de tabela GFM, como `|---|:--:|`.
const TABLE_DELIMITER = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/m

export const isTooLarge = (text: string): boolean => new TextEncoder().encode(text).length > MAX_BYTES

export function isTooComplex(text: string): boolean {
  let quotes = 0
  for (const [prefix] of text.matchAll(PREFIX)) {
    if (prefix.length > MAX_PREFIX) return true
    quotes += count(prefix, '>')
  }
  if (quotes > MAX_QUOTES) return true
  if (Array.from(text.matchAll(NESTED_ITEM)).length > MAX_NESTED_ITEMS) return true
  if (count(text, '[') > MAX_BRACKETS) return true
  return TABLE_DELIMITER.test(text) && count(text, '|') > MAX_PIPES
}

const count = (text: string, char: string): number => text.split(char).length - 1
