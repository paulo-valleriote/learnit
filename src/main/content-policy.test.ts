import { describe, expect, it } from 'vitest'
import { CONTENT_POLICY } from './content-policy'
import { SYSTEM_PROMPT } from './organize'

// A regra fica em um módulo só e entra no prompt de Organizar (spec, seção 7). Sem lista de palavras.
describe('política de conteúdo', () => {
  it('é o trecho do prompt de Organizar, inteiro', () => {
    expect(SYSTEM_PROMPT).toContain(CONTENT_POLICY)
  })

  it('define a recusa total pelo campo recusa, com seções e avisos vazios', () => {
    expect(CONTENT_POLICY).toContain('"recusa"')
    expect(CONTENT_POLICY).toContain('"secoes" e "avisos" vazios')
  })

  it('define a recusa parcial: o trecho é omitido e o resto sai', () => {
    expect(CONTENT_POLICY).toContain('omita esse trecho')
    expect(CONTENT_POLICY).toContain('produza o resto')
  })

  it('deixa o assunto livre e não tem lista de palavras', () => {
    for (const subject of ['Direito Penal', 'farmacologia', 'história', 'educação sexual', 'segurança da informação']) {
      expect(CONTENT_POLICY).toContain(subject)
    }
    expect(CONTENT_POLICY).not.toMatch(/palavras proibidas|lista de palavras/i)
  })
})
