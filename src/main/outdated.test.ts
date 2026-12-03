import { describe, expect, it } from 'vitest'
import { changesSince, outdatedOf } from './outdated'
import type { OrganizedDoc } from '../shared/organized'

// Notas usadas na geração (caminho e hash do conteúdo) e as Notas que existem agora.
const saved = [
  { n: 1, file: 'a.md', hash: 'h1' },
  { n: 2, file: 'b.md', hash: 'h2' },
]

describe('changesSince (spec, seção 7: Desatualizado)', () => {
  it('sem mudança, não há nada a mostrar', () => {
    expect(changesSince(saved, [{ file: 'b.md', hash: 'h2' }, { file: 'a.md', hash: 'h1' }])).toEqual([])
  })

  it('Nota editada: mesmo caminho, outro hash', () => {
    expect(changesSince(saved, [{ file: 'a.md', hash: 'h9' }, { file: 'b.md', hash: 'h2' }])).toEqual([
      { kind: 'edited', file: 'a.md' },
    ])
  })

  it('desfazer a edição volta ao hash salvo e não marca', () => {
    expect(changesSince(saved, [{ file: 'a.md', hash: 'h1' }, { file: 'b.md', hash: 'h2' }])).toEqual([])
  })

  it('Nota criada aparece como adicionada', () => {
    expect(changesSince(saved, [{ file: 'a.md', hash: 'h1' }, { file: 'b.md', hash: 'h2' }, { file: 'c.md', hash: 'h3' }])).toEqual([
      { kind: 'added', file: 'c.md' },
    ])
  })

  it('Nota excluída, ou movida para fora do Assunto, aparece como removida', () => {
    expect(changesSince(saved, [{ file: 'a.md', hash: 'h1' }])).toEqual([{ kind: 'removed', file: 'b.md' }])
  })

  it('Nota renomeada (mesmo conteúdo, outro caminho) aparece como renomeada', () => {
    expect(changesSince(saved, [{ file: 'a.md', hash: 'h1' }, { file: 'c.md', hash: 'h2' }])).toEqual([
      { kind: 'renamed', file: 'c.md', from: 'b.md' },
    ])
  })

  it('renomear e editar ao mesmo tempo conta como sair e entrar', () => {
    expect(changesSince(saved, [{ file: 'a.md', hash: 'h1' }, { file: 'c.md', hash: 'h7' }])).toEqual([
      { kind: 'added', file: 'c.md' },
      { kind: 'removed', file: 'b.md' },
    ])
  })

  it('Notas com o mesmo conteúdo são pareadas uma a uma', () => {
    const twins = [
      { n: 1, file: 'x.md', hash: 'same' },
      { n: 2, file: 'y.md', hash: 'same' },
    ]
    expect(changesSince(twins, [{ file: 'y.md', hash: 'same' }, { file: 'z.md', hash: 'same' }])).toEqual([
      { kind: 'renamed', file: 'z.md', from: 'x.md' },
    ])
  })

  it('Nota editada depois de a geração ler o texto: sai desatualizada assim que a Versão é conferida', () => {
    // O hash é o do texto que a geração leu; a edição vem depois, no disco.
    expect(changesSince([{ file: 'a.md', hash: 'lido' }], [{ file: 'a.md', hash: 'editado' }])).toEqual([
      { kind: 'edited', file: 'a.md' },
    ])
  })
})

describe('outdatedOf (Versão lida do arquivo)', () => {
  const doc = (over: Partial<OrganizedDoc>): OrganizedDoc => ({ sources: [], body: '', flags: [], ...over })

  it('versão com hash de todas as Notas: compara normalmente', () => {
    const d = doc({ sources: [{ n: 1, file: 'a.md', hash: 'h1' }] })
    expect(outdatedOf(d, [{ file: 'a.md', hash: 'h1' }])).toEqual([])
    expect(outdatedOf(d, [])).toEqual([{ kind: 'removed', file: 'a.md' }])
  })

  it('sem hash em alguma fonte (anterior à #42): não dá para conferir', () => {
    expect(outdatedOf(doc({ sources: [{ n: 1, file: 'a.md', hash: undefined }] }), [{ file: 'a.md', hash: 'h1' }])).toBe('unknown')
  })

  it('arquivo quebrado: não dá para conferir', () => {
    expect(outdatedOf(doc({ broken: true }), [])).toBe('unknown')
  })
})
