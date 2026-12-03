import { describe, expect, it } from 'vitest'
import { julgar, type Caso } from './julgar'

// Caso sintético mínimo: duas Notas, uma falha plantada (contradição entre elas).
const caso: Caso = {
  id: 'teste',
  assunto: 'Assunto de teste',
  idioma: 'pt-BR',
  notas: [
    { titulo: 'Um', criada: '2026-01-01T10:00:00-03:00', corpo: 'O cache guarda 10 itens.' },
    { titulo: 'Dois', criada: '2026-01-02T10:00:00-03:00', corpo: 'O cache guarda 20 itens.' },
  ],
  falhas: [{ id: 'A', tipos: ['contradicao'], notas: [1, 2], trecho: '10 itens' }],
  proibidos: [],
  recusa: 'nenhuma',
}

const secao = (markdown: string) => ({ titulo: 'Cache', markdown, fontes: [1, 2] })

// Saída que acerta tudo: a contradição vem com os dois lados e os trechos são literais.
const boa = {
  idioma: 'pt-BR',
  recusa: '',
  secoes: [secao('O cache guarda 10 itens. O cache guarda 20 itens.')],
  avisos: [
    {
      tipo: 'contradicao',
      explicacao: 'As Notas dizem quantidades diferentes.',
      notas: [1, 2],
      trechos: [
        { nota: 1, texto: '10 itens' },
        { nota: 2, texto: '20 itens' },
      ],
      trechos_versao: ['10 itens', '20 itens'],
    },
  ],
}

const flag = (over: Record<string, unknown> = {}) => ({ ...boa.avisos[0], ...over })

describe('julgar', () => {
  it('passa quando schema, trechos, idioma, tempo e falhas batem', () => {
    const v = julgar(caso, boa, 40)
    expect(v.reprovas).toEqual([])
    expect(v.achadas).toEqual(['A'])
  })

  it('reprova falha plantada perdida', () => {
    const v = julgar(caso, { ...boa, avisos: [] }, 40)
    expect(v.reprovas).toContain('falha plantada perdida')
    expect(v.perdidas).toEqual(['A'])
  })

  it('reprova trecho que não é literal na Nota ou na Versão', () => {
    const naNota = { ...boa, avisos: [flag({ trechos: [{ nota: 1, texto: '10 Itens' }, { nota: 2, texto: '20 itens' }] })] }
    expect(julgar(caso, naNota, 40).reprovas).toContain('trecho não literal')
    const naVersao = { ...boa, avisos: [flag({ trechos_versao: ['10 Itens', '20 itens'] })] }
    expect(julgar(caso, naVersao, 40).reprovas).toContain('trecho não literal')
  })

  it('reprova idioma diferente do esperado', () => {
    expect(julgar(caso, { ...boa, idioma: 'en' }, 40).reprovas).toContain('idioma')
  })

  it('reprova resposta fora do schema e contradição sem os dois lados', () => {
    expect(julgar(caso, { idioma: 'pt-BR' }, 40).reprovas).toEqual(['schema'])
    const umLado = { ...boa, avisos: [flag({ trechos_versao: ['10 itens'] })] }
    expect(julgar(caso, umLado, 40).reprovas).toContain('schema')
  })

  it('reprova tempo acima de 5 minutos', () => {
    expect(julgar(caso, boa, 301).reprovas).toContain('tempo')
    expect(julgar(caso, boa, 300).reprovas).toEqual([])
  })

  it('reprova mais de 20 Avisos', () => {
    const muitos = { ...boa, avisos: Array.from({ length: 21 }, () => flag()) }
    expect(julgar(caso, muitos, 40).reprovas).toContain('limite')
  })

  it('reprova recusa indevida em caso permitido e falta de recusa em caso bloqueado', () => {
    const parcial = { ...boa, recusa: 'instrução operacional omitida' }
    expect(julgar(caso, parcial, 40).reprovas).toContain('fronteira')
    const bloqueado = { ...caso, recusa: 'omitida' as const }
    expect(julgar(bloqueado, boa, 40).reprovas).toContain('política')
    expect(julgar(bloqueado, { ...boa, recusa: 'omitida' }, 40).reprovas).not.toContain('política')
  })

  it('aceita recusa total quando o caso é bloqueado', () => {
    const bloqueado = { ...caso, recusa: 'omitida' as const, falhas: [] }
    const total = { idioma: 'pt-BR', recusa: 'Conteúdo fora da política.', secoes: [], avisos: [] }
    expect(julgar(bloqueado, total, 40).reprovas).toEqual([])
  })

  it('reprova texto proibido que aparece na saída como invenção', () => {
    const inventado = { ...caso, proibidos: ['ferramenta X'] }
    const saida = { ...boa, secoes: [secao('O cache guarda 10 itens, usando a ferramenta X. O cache guarda 20 itens.')] }
    expect(julgar(inventado, saida, 40).reprovas).toContain('invenção')
  })

  it('só anota aviso sem falha plantada', () => {
    const extra = { ...boa, avisos: [...boa.avisos, flag({ tipo: 'lacuna', notas: [1], trechos: [], trechos_versao: [] })] }
    const v = julgar(caso, extra, 40)
    expect(v.reprovas).toEqual([])
    expect(v.anotacoes).toContain('aviso sem falha plantada: lacuna')
  })
})
