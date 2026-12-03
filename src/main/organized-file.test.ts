import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readOrganized, writeOrganized } from './organized-file'

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'learnit-org-'))
  mkdirSync(join(root, 'Saga'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const file = () => join(root, 'Saga', '_generated', 'Organized version.md')

describe('Versão organizada no disco', () => {
  it('não existe antes da primeira geração', () => {
    expect(readOrganized(root, 'Saga')).toBeUndefined()
  })

  it('grava na pasta _generated e lê de volta', () => {
    const content = '---\ngenerated: 2026-12-03T10:00:00-03:00\nmodel: m\nnotes: []\n---\n\n## T\n\nCorpo.\n'
    writeOrganized(root, 'Saga', content)
    expect(readFileSync(file(), 'utf8')).toBe(content)
    expect(readOrganized(root, 'Saga')?.body).toBe('## T\n\nCorpo.')
    expect(readdirSync(join(root, 'Saga', '_generated'))).toEqual(['Organized version.md'])
  })

  it('arquivo maior que 1 MB abre como quebrado, sem ser lido inteiro', () => {
    mkdirSync(join(root, 'Saga', '_generated'))
    writeFileSync(file(), '')
    truncateSync(file(), 1024 * 1024 + 1)
    expect(readOrganized(root, 'Saga')?.broken).toBe(true)
  })
})

describe('revisão da #39: Assunto sumido e links', () => {
  it('não recria o Assunto sumido ao gravar', () => {
    rmSync(join(root, 'Saga'), { recursive: true, force: true })
    expect(() => writeOrganized(root, 'Saga', 'x')).toThrow()
    expect(existsSync(join(root, 'Saga'))).toBe(false)
  })

  it('_generated que é link não é lido nem escrito', () => {
    const outside = mkdtempSync(join(tmpdir(), 'learnit-link-'))
    symlinkSync(outside, join(root, 'Saga', '_generated'), 'dir')
    expect(readOrganized(root, 'Saga')?.broken).toBe(true)
    expect(() => writeOrganized(root, 'Saga', 'x')).toThrow()
    expect(readdirSync(outside)).toEqual([])
    rmSync(outside, { recursive: true, force: true })
  })
})
