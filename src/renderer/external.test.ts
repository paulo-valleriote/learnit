import { describe, expect, it } from 'vitest'
import { externalChange } from './external'

// Spec, seção 3: o que acontece com a Nota aberta quando o disco muda por fora.
describe('mudança por fora da Nota aberta', () => {
  it('sem mudança no disco, nada acontece', () => {
    expect(externalChange('texto', 'texto', false)).toBe('keep')
    expect(externalChange('texto', 'texto', true)).toBe('keep')
  })

  it('sem pendência, recarrega em silêncio', () => {
    expect(externalChange('de fora', 'texto', false)).toBe('reload')
  })

  it('com pendência, o texto do app vai para o conflito', () => {
    expect(externalChange('de fora', 'texto', true)).toBe('conflict')
  })

  it('sumida ou ilegível: sem pendência fecha; com pendência, conflito', () => {
    expect(externalChange(undefined, 'texto', false)).toBe('gone')
    expect(externalChange(undefined, 'texto', true)).toBe('conflict')
  })
})
