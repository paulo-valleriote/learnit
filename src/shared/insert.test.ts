import { describe, expect, it } from 'vitest'
import { insertSegment } from './insert'

describe('insertSegment', () => {
  it('troca a seleção pelo trecho e deixa o cursor depois dele', () => {
    expect(insertSegment('abc xyz', { start: 4, end: 7 }, 'novo', false)).toEqual({ value: 'abc novo', caret: 8 })
  })

  it('sem seleção, insere na posição do cursor sem tocar o texto depois', () => {
    expect(insertSegment('Antes depois', { start: 6, end: 6 }, 'Oi.', false)).toEqual({
      value: 'Antes Oi.depois',
      caret: 9,
    })
  })

  it('separa palavras com espaço, sem duplicar', () => {
    const first = insertSegment('', { start: 0, end: 0 }, 'Primeiro', false)!
    const second = insertSegment(first.value, { start: first.caret, end: first.caret }, 'segundo', false)!
    expect(second.value).toBe('Primeiro segundo')
    expect(insertSegment('Oi\n', { start: 3, end: 3 }, 'terceiro', false)!.value).toBe('Oi\nterceiro')
  })

  it('parágrafo: duas quebras antes do trecho quando há texto antes', () => {
    const out = insertSegment('Texto.  ', { start: 8, end: 8 }, 'Novo parágrafo.', true)!
    expect(out.value).toBe('Texto.\n\nNovo parágrafo.')
    expect(out.caret).toBe(out.value.length)
  })

  it('parágrafo sem texto antes não põe quebras', () => {
    expect(insertSegment('', { start: 0, end: 0 }, 'Início.', true)!.value).toBe('Início.')
  })

  it('trecho vazio ou só espaço não muda nada', () => {
    expect(insertSegment('abc', { start: 3, end: 3 }, '   ', false)).toBeUndefined()
  })
})
