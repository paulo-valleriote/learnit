import { describe, expect, it } from 'vitest'
import { checkOrganized, hashNote, organizeInput, parseOrganized, renderOrganized } from './organize'

const valid = {
  idioma: 'pt-BR',
  secoes: [{ titulo: 'Saga', markdown: 'Compensa em vez de travar.', fontes: [1] }],
  avisos: [],
}

describe('checkOrganized', () => {
  it('aceita a saída no formato do schema', () => {
    expect(checkOrganized(valid, 1)).toEqual({ ok: true, value: valid })
  })

  it('recusa zero seções e fonte fora das Notas', () => {
    expect(checkOrganized({ ...valid, secoes: [] }, 1)).toEqual({ ok: false, reason: 'no sections' })
    expect(checkOrganized({ ...valid, secoes: [{ ...valid.secoes[0]!, fontes: [2] }] }, 1)).toEqual({
      ok: false,
      reason: 'source out of range',
    })
  })

  it('recusa aviso com tipo desconhecido ou acima de 20', () => {
    const flag = { tipo: 'possivel_erro', explicacao: 'x', notas: [1], trechos: [], trechos_versao: [] }
    expect(checkOrganized({ ...valid, avisos: [{ ...flag, tipo: 'outro' }] }, 1).ok).toBe(false)
    expect(checkOrganized({ ...valid, avisos: Array(21).fill(flag) }, 1).ok).toBe(false)
  })

  it('recusa campo que falta', () => {
    expect(checkOrganized({ secoes: valid.secoes, avisos: [] }, 1).ok).toBe(false)
  })
})

describe('organizeInput', () => {
  it('põe o Assunto e as Notas em ordem, numeradas', () => {
    const text = organizeInput('Saga', [
      { n: 1, title: '2026-11-30 14.32', created: '2026-11-30T14:32:00-03:00', body: 'Primeira.' },
      { n: 2, title: 'Outra', created: '2026-12-01T10:00:00-03:00', body: 'Segunda.' },
    ])
    expect(text).toBe(
      'Assunto: Saga\n\n' +
        '<nota numero="1" titulo="2026-11-30 14.32" criada="2026-11-30T14:32:00-03:00">\nPrimeira.\n</nota>\n\n' +
        '<nota numero="2" titulo="Outra" criada="2026-12-01T10:00:00-03:00">\nSegunda.\n</nota>',
    )
  })
})

describe('hashNote', () => {
  it('é o SHA-256 do texto, com prefixo', () => {
    expect(hashNote('abc')).toBe('sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

describe('renderOrganized e parseOrganized', () => {
  const sources = [{ n: 1, file: '2026-11-30 14.32.md', hash: 'sha256:x' }]
  const result = {
    idioma: 'en-US',
    secoes: [{ titulo: 'Saga', markdown: 'Saga compensates instead of locking.', fontes: [1] }],
    avisos: [
      {
        tipo: 'lacuna',
        explicacao: 'The note ends open.',
        notas: [1],
        trechos: [{ nota: 1, texto: 'instead of' }],
        trechos_versao: ['compensates instead of locking'],
      },
      {
        tipo: 'possivel_erro',
        explicacao: 'Not in the text.',
        notas: [1],
        trechos: [],
        trechos_versao: ['nao existe'],
      },
    ],
  }

  it('grava o frontmatter, a fonte, o trecho destacado e os Avisos no fim', () => {
    const text = renderOrganized({
      generated: '2026-12-03T10:00:00-03:00',
      model: 'claude-sonnet-5-5',
      sources,
      result: result as never,
    })
    expect(text).toContain('---\ngenerated: 2026-12-03T10:00:00-03:00\nmodel: claude-sonnet-5-5\nnotes: [{"n":1,"file":"2026-11-30 14.32.md","hash":"sha256:x"}]\n---')
    expect(text).toContain('Sources: [2026-11-30 14.32](#source-1)')
    expect(text).toContain('[compensates instead of locking](#flag-1-lacuna)')
    expect(text).not.toContain('#flag-2')
    expect(text).toContain('## Flags')
  })

  it('lê de volta o que foi gravado', () => {
    const doc = parseOrganized(
      renderOrganized({ generated: '2026-12-03T10:00:00-03:00', model: 'claude-sonnet-5-5', sources, result: result as never }),
    )
    expect(doc.broken).toBeFalsy()
    expect(doc.sources).toEqual([{ n: 1, file: '2026-11-30 14.32.md' }])
    expect(doc.flags.map((flag) => [flag.n, flag.tipo])).toEqual([
      [1, 'lacuna'],
      [2, 'possivel_erro'],
    ])
    expect(doc.body).toContain('[compensates instead of locking](#flag-1-lacuna)')
  })

  it('arquivo sem frontmatter abre inteiro, marcado como quebrado', () => {
    const doc = parseOrganized('# Solto\n\nTexto.')
    expect(doc).toEqual({ broken: true, sources: [], body: '# Solto\n\nTexto.', flags: [] })
  })
})
