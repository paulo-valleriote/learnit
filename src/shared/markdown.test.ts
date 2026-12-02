import { describe, expect, it } from 'vitest'
import { isTooComplex, isTooLarge, MAX_BYTES } from './markdown'

describe('limites do Markdown (spec, seções 3 e 10)', () => {
  it('aceita até 1 MB e recusa acima, contando bytes UTF-8', () => {
    expect(isTooLarge('a'.repeat(MAX_BYTES))).toBe(false)
    expect(isTooLarge('a'.repeat(MAX_BYTES + 1))).toBe(true)
    expect(isTooLarge('é'.repeat(MAX_BYTES / 2 + 1))).toBe(true)
  })

  describe('notas comuns passam', () => {
    it('código indentado com 8 espaços, 3000 linhas', () => {
      expect(isTooComplex(Array.from({ length: 3000 }, (_, i) => `        linha ${i}`).join('\n'))).toBe(false)
    })

    it('1200 itens de topo com [n] e links', () => {
      const note = Array.from({ length: 1200 }, (_, i) => `- item [${i}] veja [link](https://exemplo.com/${i})`)
      expect(isTooComplex(note.join('\n'))).toBe(false)
    })

    it('texto com muitos `|` sem tabela', () => {
      expect(isTooComplex(Array.from({ length: 200 }, () => 'a | b | c | d | e | f | g | h').join('\n\n'))).toBe(false)
    })

    it('tabela de 500 linhas', () => {
      expect(isTooComplex('| a | b |\n|---|---|\n' + '| x | y |\n'.repeat(500))).toBe(false)
    })

    it('listas aninhadas e citações normais', () => {
      expect(isTooComplex('- a\n  - b\n    - c\n\n> citação\n> > aninhada')).toBe(false)
    })
  })

  describe('hostil é recusado', () => {
    it('linha com recuo ou `>` além de 40 caracteres', () => {
      expect(isTooComplex('>'.repeat(5000) + ' x')).toBe(true)
      expect(isTooComplex(' '.repeat(50) + 'x')).toBe(true)
    })

    it('muitos `>` somados, mesmo em linhas curtas', () => {
      expect(isTooComplex(Array.from({ length: 1000 }, () => '>'.repeat(20) + ' x').join('\n'))).toBe(true)
    })

    it('listas aninhadas em volume', () => {
      expect(isTooComplex(Array.from({ length: 1500 }, (_, i) => '  '.repeat(1 + (i % 5)) + '- x').join('\n'))).toBe(true)
    })

    it('colchetes em volume', () => {
      expect(isTooComplex('[a]('.repeat(6000))).toBe(true)
    })

    it('tabela com `|` em volume', () => {
      expect(isTooComplex('| a |\n|---|\n' + '| x | y | z |\n'.repeat(2000))).toBe(true)
    })
  })
})
