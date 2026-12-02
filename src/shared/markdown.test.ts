import { describe, expect, it } from 'vitest'
import { isTooComplex, isTooLarge, MAX_BYTES } from './markdown'

describe('limites do Markdown (spec, seções 3 e 10)', () => {
  it('aceita até 1 MB e recusa acima, contando bytes UTF-8', () => {
    expect(isTooLarge('a'.repeat(MAX_BYTES))).toBe(false)
    expect(isTooLarge('a'.repeat(MAX_BYTES + 1))).toBe(true)
    expect(isTooLarge('é'.repeat(MAX_BYTES / 2 + 1))).toBe(true)
  })

  it('recusa aninhamento profundo em qualquer linha', () => {
    expect(isTooComplex('>'.repeat(5000) + ' x')).toBe(true)
    expect(isTooComplex('texto\n' + ' '.repeat(500) + '- item')).toBe(true)
    expect(isTooComplex('> '.repeat(20) + 'ok')).toBe(false)
    expect(isTooComplex('- a\n  - b\n    - c')).toBe(false)
  })

  it('recusa volume de colchetes e de tabela que deixaria a análise quadrática', () => {
    expect(isTooComplex('[a]('.repeat(5000))).toBe(true)
    expect(isTooComplex('| a |\n'.repeat(5000))).toBe(true)
    expect(isTooComplex('[um](https://exemplo.com) e [dois]\n'.repeat(20))).toBe(false)
  })

  it('recusa soma de recuos grande mesmo com linhas curtas', () => {
    expect(isTooComplex((' '.repeat(30) + '- x\n').repeat(1000))).toBe(true)
  })
})
