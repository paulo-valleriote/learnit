// Limites do Markdown não confiável (spec, seções 3 e 10). Medidos: certas formas somem em tempo quadrático
// (colchetes, linhas de tabela) ou estouram a pilha (citações e listas muito aninhadas). Acima disso, nem analisa.
export const MAX_BYTES = 1024 * 1024
const MAX_PREFIX = 40
const MAX_TOTAL_PREFIX = 20_000
const MAX_BRACKETS = 2_000
const MAX_PIPES = 5_000
const PREFIX = /^[ \t>]+/gm

export const isTooLarge = (text: string): boolean => new TextEncoder().encode(text).length > MAX_BYTES

// Recuo ou `>` no início da linha dá o aninhamento; colchetes e `|` dão o custo de links e tabelas.
export function isTooComplex(text: string): boolean {
  let total = 0
  for (const [prefix] of text.matchAll(PREFIX)) {
    total += prefix.length
    if (prefix.length > MAX_PREFIX || total > MAX_TOTAL_PREFIX) return true
  }
  return count(text, '[') > MAX_BRACKETS || count(text, '|') > MAX_PIPES
}

const count = (text: string, char: string): number => text.split(char).length - 1
