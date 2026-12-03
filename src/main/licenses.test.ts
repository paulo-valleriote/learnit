import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { licensesFile } from './licenses'

describe('licensesFile (spec, seção 13: item Licenses no menu de ajuda)', () => {
  it('instalado, o arquivo fica nos recursos do app', () => {
    expect(licensesFile(true, '/app/resources', '/repo')).toBe(join('/app', 'resources', 'THIRD_PARTY_NOTICES.txt'))
  })

  it('em desenvolvimento, o arquivo gerado fica em dist', () => {
    expect(licensesFile(false, '/app/resources', '/repo')).toBe(join('/repo', 'dist', 'THIRD_PARTY_NOTICES.txt'))
  })
})
