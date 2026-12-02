import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  createNote,
  createSubject,
  deleteNote,
  deleteSubject,
  discardNote,
  listNotes,
  listSubjects,
  moveNote,
  readNote,
  renameNote,
  folderExists,
  renameSubject,
  saveConflict,
  saveNote,
} from './notes'

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'learnit-notes-'))
})

const put = (path: string, content: string | Buffer) => writeFileSync(join(root, path), content)
const get = (path: string) => readFileSync(join(root, path), 'utf8')
const now = new Date(2026, 10, 30, 14, 32, 5)

describe('Assuntos', () => {
  it('é uma pasta da raiz, em ordem de nome, e vazio é válido', () => {
    expect(createSubject(root, 'Saga')).toBe('Saga')
    mkdirSync(join(root, 'álgebra'))
    expect(listSubjects(root)).toEqual(['álgebra', 'Saga'])
    expect(listNotes(root, 'Saga')).toEqual([])
  })

  it.each([
    ['a\\b/c:d*e?f"g<h>i|j', 'a-b-c-d-e-f-g-h-i-j'],
    ['  Redes.  ', 'Redes'],
    ['.oculto', 'oculto'],
    ['__init', 'init'],
    ['con', 'con-'],
    ['NUL.txt', 'NUL-.txt'],
    ['linha\nquebrada', 'linha-quebrada'],
  ])('troca o que não pode virar nome: %j', (typed, name) => {
    expect(createSubject(root, typed)).toBe(name)
    expect(listSubjects(root)).toEqual([name])
  })

  it.each(['', '   ', '..', '_'])('recusa nome sem nada aproveitável: %j', (typed) => {
    expect(() => createSubject(root, typed)).toThrow()
    expect(readdirSync(root)).toEqual([])
  })

  it('numera o repetido sem diferenciar maiúsculas, inclusive contra arquivos', () => {
    createSubject(root, 'Saga')
    expect(createSubject(root, 'saga')).toBe('saga (2)')
    expect(createSubject(root, 'SAGA')).toBe('SAGA (3)')
    put('Redes', 'um arquivo solto')
    expect(createSubject(root, 'redes')).toBe('redes (2)')
    expect(get('Redes')).toBe('um arquivo solto')
  })

  it('não recria a pasta raiz sumida', () => {
    const gone = join(root, 'sumiu')
    expect(() => createSubject(gone, 'Saga')).toThrow()
    expect(() => listSubjects(gone)).toThrow()
    expect(existsSync(gone)).toBe(false)
  })
})

describe('Notas', () => {
  beforeEach(() => {
    createSubject(root, 'Saga')
  })

  it('nasce com a data e hora no nome e só `created` no frontmatter', () => {
    const note = createNote(root, 'Saga', now)
    expect(note.file).toBe('2026-11-30 14.32.md')
    expect(note.title).toBe('2026-11-30 14.32')
    expect(get('Saga/2026-11-30 14.32.md')).toMatch(/^---\ncreated: 2026-11-30T14:32:05[+-]\d\d:\d\d\n---\n\n$/)
    expect(new Date(note.created).getTime()).toBe(now.getTime())
    expect(readNote(root, 'Saga', note.file)).toBe('')
    expect(createNote(root, 'Saga', now).file).toBe('2026-11-30 14.32 (2).md')
  })

  it('lista da mais nova para a mais antiga por `created`, não pela edição', () => {
    put('Saga/velha.md', '---\ncreated: 2026-01-01T10:00:00-03:00\n---\n\nx')
    put('Saga/nova.md', '---\ncreated: "2026-05-01T10:00:00-03:00"\n---\n\ny')
    put('Saga/sem.md', 'sem frontmatter')
    const march = new Date('2026-03-01T00:00:00Z')
    utimesSync(join(root, 'Saga/sem.md'), march, march)
    saveNote(root, 'Saga', 'velha.md', 'editada agora')
    expect(listNotes(root, 'Saga').map((note) => note.title)).toEqual(['nova', 'sem', 'velha'])
  })

  it('salva o texto preservando campos desconhecidos, links e imagens', () => {
    const header = '---\ncreated: 2026-01-01T10:00:00-03:00\ntags:\n  - a\nautor: eu\n---\n\n'
    put('Saga/n.md', `${header}![img](x.png) [l](http://a)`)
    expect(readNote(root, 'Saga', 'n.md')).toBe('![img](x.png) [l](http://a)')
    saveNote(root, 'Saga', 'n.md', 'novo\ntexto')
    expect(get('Saga/n.md')).toBe(`${header}novo\ntexto`)
    expect(readdirSync(join(root, 'Saga'))).toEqual(['n.md'])
  })

  it('mantém BOM e CRLF de um arquivo feito por fora', () => {
    put('Saga/n.md', '\uFEFF---\r\ncreated: 2026-01-01T10:00:00Z\r\n---\r\n\r\num\r\ndois')
    expect(readNote(root, 'Saga', 'n.md')).toBe('um\ndois')
    saveNote(root, 'Saga', 'n.md', 'um\ntrês')
    expect(get('Saga/n.md')).toBe('\uFEFF---\r\ncreated: 2026-01-01T10:00:00Z\r\n---\r\n\r\num\r\ntrês')
  })

  it.each(['só texto', '---\nsem fim', '---\numa frase solta\n---\nresto'])(
    'abre inteiro, sem escrever, o que não tem frontmatter válido: %j',
    (content) => {
      put('Saga/n.md', content)
      const before = listNotes(root, 'Saga')
      expect(readNote(root, 'Saga', 'n.md')).toBe(content)
      expect(listNotes(root, 'Saga')).toEqual(before)
      expect(get('Saga/n.md')).toBe(content)
    },
  )

  it.each([
    ['não é UTF-8', Buffer.from([0x61, 0xff, 0xfe])],
    ['passa de 1 MB', Buffer.alloc(1024 * 1024 + 1, 'a')],
  ])('não abre nem altera a Nota que %s', (_, content) => {
    put('Saga/n.md', content)
    expect(listNotes(root, 'Saga').map((note) => note.title)).toEqual(['n'])
    expect(() => readNote(root, 'Saga', 'n.md')).toThrow()
    expect(() => saveNote(root, 'Saga', 'n.md', 'x')).toThrow()
    expect(readFileSync(join(root, 'Saga/n.md')).equals(content)).toBe(true)
  })

  it('salvar não recria uma Nota que não existe mais', () => {
    expect(saveNote(root, 'Saga', 'sumida.md', 'x')).toBe('gone')
    expect(readdirSync(join(root, 'Saga'))).toEqual([])
  })

  it('salvar não recria a pasta do Assunto que sumiu', () => {
    expect(saveNote(root, 'Sumiu', 'n.md', 'x', '')).toBe('gone')
    expect(existsSync(join(root, 'Sumiu'))).toBe(false)
  })

  it('não grava por cima de mudança feita por fora desde o último texto visto', () => {
    put('Saga/n.md', '---\ncreated: 2026-01-01T10:00:00Z\n---\n\nde fora')
    expect(saveNote(root, 'Saga', 'n.md', 'meu', 'antigo')).toBe('changed')
    expect(get('Saga/n.md')).toContain('de fora')
    expect(saveNote(root, 'Saga', 'n.md', 'meu', 'de fora')).toBe('saved')
    expect(get('Saga/n.md')).toContain('meu')
  })

  it('compara o texto visto sem diferença de quebra de linha', () => {
    put('Saga/n.md', '---\r\ncreated: 2026-01-01T10:00:00Z\r\n---\r\n\r\num\r\ndois')
    expect(saveNote(root, 'Saga', 'n.md', 'um\nTRÊS', 'um\ndois')).toBe('saved')
  })

  it('o título renomeia o arquivo sem sobrescrever outro', () => {
    put('Saga/Outra.md', 'da outra')
    put('Saga/a.md', 'da a')
    expect(renameNote(root, 'Saga', 'a.md', 'outra')).toBe('outra (2).md')
    expect(get('Saga/Outra.md')).toBe('da outra')
    expect(get('Saga/outra (2).md')).toBe('da a')
    expect(readdirSync(join(root, 'Saga')).sort()).toEqual(['Outra.md', 'outra (2).md'])
  })

  it('renomeia mudando só maiúsculas e troca os caracteres proibidos', () => {
    put('Saga/a.md', 'x')
    expect(renameNote(root, 'Saga', 'a.md', 'A')).toBe('A.md')
    expect(readdirSync(join(root, 'Saga'))).toEqual(['A.md'])
    expect(renameNote(root, 'Saga', 'A.md', 'E/S: 1?')).toBe('E-S- 1-.md')
    expect(renameNote(root, 'Saga', 'E-S- 1-.md', '_rascunho')).toBe('_rascunho.md')
  })

  it('título vazio ou igual não muda nada', () => {
    put('Saga/a.md', 'x')
    expect(renameNote(root, 'Saga', 'a.md', '  ')).toBe('a.md')
    expect(renameNote(root, 'Saga', 'a.md', 'a')).toBe('a.md')
    expect(readdirSync(join(root, 'Saga'))).toEqual(['a.md'])
  })
})

describe('mover e renomear', () => {
  beforeEach(() => {
    createSubject(root, 'Saga')
    createSubject(root, 'Redes')
  })

  it('move a Nota sem sobrescrever a de mesmo nome no destino', () => {
    put('Saga/a.md', 'da Saga')
    put('Redes/A.md', 'de Redes')
    expect(moveNote(root, 'Saga', 'a.md', 'Redes')).toBe('a (2).md')
    expect(get('Redes/A.md')).toBe('de Redes')
    expect(get('Redes/a (2).md')).toBe('da Saga')
    expect(listNotes(root, 'Saga')).toEqual([])
  })

  it('mover para um Assunto sumido não perde nem recria nada', () => {
    put('Saga/a.md', 'x')
    expect(() => moveNote(root, 'Saga', 'a.md', 'Sumido')).toThrow()
    expect(get('Saga/a.md')).toBe('x')
    expect(existsSync(join(root, 'Sumido'))).toBe(false)
  })

  it('renomear o Assunto leva `_generated/` junto', () => {
    mkdirSync(join(root, 'Saga/_generated'))
    put('Saga/_generated/Organized version.md', 'gerada')
    put('Saga/a.md', 'x')
    expect(renameSubject(root, 'Saga', 'Sagas')).toBe('Sagas')
    expect(get('Sagas/_generated/Organized version.md')).toBe('gerada')
    expect(get('Sagas/a.md')).toBe('x')
    expect(listSubjects(root)).toEqual(['Redes', 'Sagas'])
  })

  it('renomear o Assunto não sobrescreve outro, mesmo vazio, e muda só maiúsculas', () => {
    expect(renameSubject(root, 'Saga', 'redes')).toBe('redes (2)')
    expect(renameSubject(root, 'redes (2)', 'REDES (2)')).toBe('REDES (2)')
    expect(renameSubject(root, 'REDES (2)', ' __ ')).toBe('REDES (2)')
    expect(listSubjects(root)).toEqual(['Redes', 'REDES (2)'])
  })
})

describe('excluir', () => {
  beforeEach(() => {
    createSubject(root, 'Saga')
    put('Saga/a.md', 'texto')
  })

  it('entrega o caminho à Lixeira', async () => {
    const sent: string[] = []
    const trash = async (path: string) => void sent.push(path)
    await deleteNote(root, 'Saga', 'a.md', trash)
    await deleteSubject(root, 'Saga', trash)
    expect(sent).toEqual([join(root, 'Saga', 'a.md'), join(root, 'Saga')])
  })

  it('com a Lixeira falhando, mostra o erro e não apaga nada', async () => {
    const broken = async () => {
      throw new Error('no recycle bin')
    }
    for (const attempt of [deleteNote(root, 'Saga', 'a.md', broken), deleteSubject(root, 'Saga', broken)]) {
      await expect(attempt).rejects.toThrow(/nothing was deleted\. no recycle bin/)
    }
    expect(get('Saga/a.md')).toBe('texto')
  })

  it('não manda para a Lixeira nada fora de um Assunto', async () => {
    const trash = async () => {
      throw new Error('não devia chegar aqui')
    }
    await expect(deleteSubject(root, '..', trash)).rejects.toThrow('Invalid')
    await expect(deleteNote(root, 'Saga', '../a.md', trash)).rejects.toThrow('Invalid')
  })
})

describe('descartar a Nota abandonada sem texto', () => {
  beforeEach(() => {
    createSubject(root, 'Saga')
  })

  it('apaga a recém-criada que continua vazia, mesmo renomeada ou com espaços', () => {
    const { file } = createNote(root, 'Saga', now)
    saveNote(root, 'Saga', file, '  \n ')
    expect(discardNote(root, 'Saga', renameNote(root, 'Saga', file, 'Só o título'))).toBe(true)
    expect(listNotes(root, 'Saga')).toEqual([])
  })

  it.each([
    ['tem texto', '---\ncreated: 2026-01-01T10:00:00Z\n---\n\nx'],
    ['ganhou campos por fora', '---\ncreated: 2026-01-01T10:00:00Z\ntags: a\n---\n\n'],
    ['não foi o app que criou', ''],
  ])('mantém a Nota que %s', (_, content) => {
    put('Saga/n.md', content)
    expect(discardNote(root, 'Saga', 'n.md')).toBe(false)
    expect(get('Saga/n.md')).toBe(content)
  })
})

describe('o que fica de fora', () => {
  it('ignora e não toca em pastas . e _, .md solto, subpastas e outros arquivos', () => {
    for (const dir of ['.git', '_lixo', 'Saga', 'Saga/_generated', 'Saga/sub', 'Saga/pasta.md']) mkdirSync(join(root, dir))
    const ignored = ['solto.md', '.git/a.md', '_lixo/a.md', 'Saga/_generated/Organized version.md', 'Saga/sub/b.md', 'Saga/foto.png', 'Saga/.oculto.md']
    for (const path of ignored) put(path, path)

    expect(listSubjects(root)).toEqual(['Saga'])
    expect(listNotes(root, 'Saga')).toEqual([])
    createNote(root, 'Saga', now)
    for (const path of ignored) expect(get(path)).toBe(path)
  })

  it.each([
    ['..', 'a.md'],
    ['.git', 'a.md'],
    ['Saga/sub', 'a.md'],
    ['Saga', '../solto.md'],
    ['Saga', 'sub\\b.md'],
    ['Saga', 'foto.png'],
  ])('recusa caminho fora de um Assunto: %j %j', (subject, file) => {
    expect(() => readNote(root, subject, file)).toThrow('Invalid')
    expect(() => saveNote(root, subject, file, 'x')).toThrow('Invalid')
    expect(() => renameNote(root, subject, file, 'x')).toThrow('Invalid')
  })
})

describe('Nota ilegível', () => {
  beforeEach(() => mkdirSync(join(root, 'Saga')))
  it('aparece na lista com o motivo, e mover, renomear e excluir continuam permitidos', () => {
    put('Saga/ruim.md', Buffer.from([0x61, 0xff]))
    put('Saga/grande.md', Buffer.alloc(1024 * 1024 + 1, 'a'))
    const notes = listNotes(root, 'Saga')
    expect(Object.fromEntries(notes.map((note) => [note.title, note.unreadable]))).toEqual({
      ruim: 'This note is not UTF-8 text.',
      grande: 'This note is larger than 1 MB.',
    })
    mkdirSync(join(root, 'Redes'))
    expect(moveNote(root, 'Saga', 'ruim.md', 'Redes')).toBe('ruim.md')
    expect(renameNote(root, 'Redes', 'ruim.md', 'outra')).toBe('outra.md')
    expect(readFileSync(join(root, 'Redes/outra.md'))).toEqual(Buffer.from([0x61, 0xff]))
  })

  it('uma Nota lida normalmente não traz motivo', () => {
    createNote(root, 'Saga', now)
    expect(listNotes(root, 'Saga')[0]).not.toHaveProperty('unreadable')
  })
})

describe('texto que não pode ser salvo na Nota', () => {
  beforeEach(() => mkdirSync(join(root, 'Saga')))
  it('vai para `<título> (conflict).md` com a data da Nota, sem sobrescrever', () => {
    put('Saga/n.md', 'de fora')
    const created = '2026-01-01T13:00:00.000Z'
    expect(saveConflict(root, 'Saga', 'n', created, 'meu texto')).toBe('n (conflict).md')
    expect(saveConflict(root, 'Saga', 'n', created, 'outro')).toBe('n (conflict) (2).md')
    expect(get('Saga/n (conflict).md')).toBe(`---\ncreated: ${created}\n---\n\nmeu texto`)
    expect(get('Saga/n.md')).toBe('de fora')
  })

  it('recria a pasta do Assunto que sumiu, mas nunca a pasta raiz', () => {
    expect(saveConflict(root, 'Sumiu', 'n', '2026-01-01T13:00:00.000Z', 'x')).toBe('n (conflict).md')
    expect(listSubjects(root)).toEqual(['Saga', 'Sumiu'])
    const gone = join(root, 'raiz')
    expect(() => saveConflict(gone, 'Saga', 'n', '2026-01-01T13:00:00.000Z', 'x')).toThrow()
    expect(existsSync(gone)).toBe(false)
  })

  it('não aceita um título que saia da pasta do Assunto', () => {
    expect(() => saveConflict(root, 'Saga', '../fora', '2026-01-01T13:00:00.000Z', 'x')).not.toThrow()
    expect(existsSync(join(root, 'fora (conflict).md'))).toBe(false)
    expect(() => saveConflict(root, 'Saga', '..', '2026-01-01T13:00:00.000Z', 'x')).toThrow('Invalid note')
  })
})

describe('pasta raiz', () => {
  it('diz se existe, sem criar nada', () => {
    expect(folderExists(root)).toBe(true)
    expect(folderExists(join(root, 'sumiu'))).toBe(false)
    expect(existsSync(join(root, 'sumiu'))).toBe(false)
  })
})
