import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { commitOrganized, ORGANIZED_ENTRY, readOrganized, stageOrganized } from './organized-file'
import { sweepStaged as sweepEntries } from './generated-file'

const sweepStaged = (root: string) => sweepEntries(root, [ORGANIZED_ENTRY])

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'learnit-org-'))
  mkdirSync(join(root, 'Saga'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const file = () => join(root, 'Saga', '_generated', 'Organized version.md')
const noTrash = vi.fn(async () => {})
// Lixeira que move para uma pasta de teste (sem o Windows); a pessoa vê o arquivo sair.
const trashTo = (folder: string) => async (path: string) => {
  mkdirSync(folder, { recursive: true })
  const { renameSync } = await import('node:fs')
  renameSync(path, join(folder, `${Date.now()}-${Math.random()}.md`))
}

describe('Versão organizada no disco', () => {
  it('não existe antes da primeira geração', () => {
    expect(readOrganized(root, 'Saga')).toBeUndefined()
  })

  it('monta em pasta temporária e, sem anterior, grava sem tocar na Lixeira', async () => {
    const staged = stageOrganized(root, 'Saga', '---\nmodel: m\n---\n\n## T\n\nCorpo.\n')
    expect(existsSync(file())).toBe(false)
    await commitOrganized(root, 'Saga', staged, noTrash)
    expect(noTrash).not.toHaveBeenCalled()
    expect(readFileSync(file(), 'utf8')).toContain('Corpo.')
    expect(readdirSync(join(root, 'Saga', '_generated'))).toEqual(['Organized version.md'])
    expect(readOrganized(root, 'Saga')?.body.trim()).toBe('## T\n\nCorpo.')
  })

  it('anterior vai para a Lixeira só depois de a nova estar pronta, e é trocada', async () => {
    await commitOrganized(root, 'Saga', stageOrganized(root, 'Saga', 'antiga'), noTrash)
    const folder = join(root, 'Lixeira')
    await commitOrganized(root, 'Saga', stageOrganized(root, 'Saga', 'nova'), trashTo(folder))
    expect(readFileSync(file(), 'utf8')).toBe('nova')
    expect(readFileSync(join(folder, readdirSync(folder)[0]!), 'utf8')).toBe('antiga')
  })

  it('sem Lixeira: a anterior fica, a nova fica guardada, e "Try again" salva sem gerar de novo', async () => {
    await commitOrganized(root, 'Saga', stageOrganized(root, 'Saga', 'antiga'), noTrash)
    const staged = stageOrganized(root, 'Saga', 'nova')
    const broken = vi.fn(async () => {
      throw new Error('sem lixeira')
    })
    await expect(commitOrganized(root, 'Saga', staged, broken)).rejects.toThrow('Recycle Bin')
    expect(readFileSync(file(), 'utf8')).toBe('antiga')
    expect(readFileSync(join(root, 'Saga', '_generated', staged, 'Organized version.md'), 'utf8')).toBe('nova')

    await commitOrganized(root, 'Saga', staged, noTrash)
    expect(readFileSync(file(), 'utf8')).toBe('nova')
    expect(existsSync(join(root, 'Saga', '_generated', staged))).toBe(false)
  })

  it('arquivo maior que 1 MB abre como quebrado, sem ser lido inteiro', () => {
    mkdirSync(join(root, 'Saga', '_generated'))
    writeFileSync(file(), '')
    truncateSync(file(), 1024 * 1024 + 1)
    expect(readOrganized(root, 'Saga')?.broken).toBe(true)
  })
})

describe('Assunto sumido e links', () => {
  it('não recria o Assunto sumido ao montar nem ao gravar', async () => {
    const staged = stageOrganized(root, 'Saga', 'x')
    rmSync(join(root, 'Saga'), { recursive: true, force: true })
    await expect(commitOrganized(root, 'Saga', staged, noTrash)).rejects.toThrow()
    expect(() => stageOrganized(root, 'Saga', 'y')).toThrow()
    expect(existsSync(join(root, 'Saga'))).toBe(false)
  })

  it('_generated que é link não é lido, montado nem escrito', async () => {
    const outside = mkdtempSync(join(tmpdir(), 'learnit-link-'))
    symlinkSync(outside, join(root, 'Saga', '_generated'), 'dir')
    expect(readOrganized(root, 'Saga')?.broken).toBe(true)
    expect(() => stageOrganized(root, 'Saga', 'x')).toThrow()
    expect(readdirSync(outside)).toEqual([])
    rmSync(outside, { recursive: true, force: true })
  })

  it('arquivo final que é link: não é trocado nem levado à Lixeira', async () => {
    const outside = mkdtempSync(join(tmpdir(), 'learnit-link-'))
    const target = join(outside, 'alvo.md')
    writeFileSync(target, 'fora')
    mkdirSync(join(root, 'Saga', '_generated'))
    symlinkSync(target, file(), 'file')
    await expect(commitOrganized(root, 'Saga', stageOrganized(root, 'Saga', 'nova'), noTrash)).rejects.toThrow()
    expect(readFileSync(target, 'utf8')).toBe('fora')
    rmSync(outside, { recursive: true, force: true })
  })
})

describe('sobras na abertura', () => {
  it('apaga as pastas temporárias de todos os Assuntos e deixa o resto', () => {
    mkdirSync(join(root, 'Outra'))
    stageOrganized(root, 'Saga', 'sobra')
    stageOrganized(root, 'Outra', 'sobra')
    mkdirSync(join(root, 'Saga', 'Nota'))
    writeFileSync(join(root, 'Saga', 'Nota.md'), 'ok')
    sweepStaged(root)
    expect(readdirSync(join(root, 'Saga', '_generated'))).toEqual([])
    expect(readdirSync(join(root, 'Outra', '_generated'))).toEqual([])
    expect(readFileSync(join(root, 'Saga', 'Nota.md'), 'utf8')).toBe('ok')
  })

  it('não segue link ao apagar sobras', () => {
    const outside = mkdtempSync(join(tmpdir(), 'learnit-link-'))
    writeFileSync(join(outside, 'guardado.md'), 'x')
    mkdirSync(join(root, 'Saga', '_generated'))
    symlinkSync(outside, join(root, 'Saga', '_generated', '.tmp-link'), 'dir')
    sweepStaged(root)
    expect(readFileSync(join(outside, 'guardado.md'), 'utf8')).toBe('x')
    rmSync(outside, { recursive: true, force: true })
  })
})

// Saída completa: frontmatter, seção e a seção de Avisos no fim, com a quebra de linha final que o render escreve.
const complete = (marker: string) => `---\ngenerated: 2026-12-03T10:00:00-03:00\nmodel: m\nnotes: []\n---\n\n## T\n\n${marker}\n\n## Avisos\n\nNo flags.\n`

describe('queda entre a Lixeira e a troca (revisão da #41)', () => {
  const gen = () => join(root, 'Saga', '_generated')

  it('sem arquivo final, na abertura a saída completa que sobrou vira a Versão organizada', () => {
    stageOrganized(root, 'Saga', complete('NOVA'))
    sweepStaged(root)
    expect(readFileSync(file(), 'utf8')).toBe(complete('NOVA'))
    expect(readdirSync(gen())).toEqual(['Organized version.md'])
  })

  it('sobra parcial (cortada no meio) não é promovida', () => {
    stageOrganized(root, 'Saga', '---\ngenerated: x\nmodel: m\nnotes: []\n---\n\n## T\n\ncortado')
    sweepStaged(root)
    expect(existsSync(file())).toBe(false)
    expect(readdirSync(gen())).toEqual([])
  })

  it('com arquivo final, a sobra não substitui a anterior', async () => {
    await commitOrganized(root, 'Saga', stageOrganized(root, 'Saga', complete('ANTIGA')), noTrash)
    stageOrganized(root, 'Saga', complete('SOBRA'))
    sweepStaged(root)
    expect(readFileSync(file(), 'utf8')).toBe(complete('ANTIGA'))
    expect(readdirSync(gen())).toEqual(['Organized version.md'])
  })

  it('link no lugar do arquivo final: nada é promovido nem apagado fora', () => {
    const outside = mkdtempSync(join(tmpdir(), 'learnit-link-'))
    writeFileSync(join(outside, 'alvo.md'), 'fora')
    mkdirSync(gen())
    symlinkSync(join(outside, 'alvo.md'), file(), 'file')
    stageOrganized(root, 'Saga', complete('NOVA'))
    sweepStaged(root)
    expect(readFileSync(join(outside, 'alvo.md'), 'utf8')).toBe('fora')
    rmSync(outside, { recursive: true, force: true })
  })

  it('Assunto removido por fora: mensagem do app, não erro do sistema, na montagem e na troca', async () => {
    rmSync(join(root, 'Saga'), { recursive: true, force: true })
    expect(() => stageOrganized(root, 'Saga', 'x')).toThrow(/folder is gone.*Nothing was saved/)
    const staged = join(root, 'Saga', '_generated', '.tmp-x')
    await expect(commitOrganized(root, 'Saga', staged, noTrash)).rejects.toThrow(/Nothing was saved/)
  })
})
