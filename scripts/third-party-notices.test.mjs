import { describe, expect, it } from 'vitest'
import { buildNotices, checkLicense, productionPackages } from './third-party-notices.mjs'

describe('productionPackages', () => {
  it('lista só o que não é dependência de desenvolvimento', () => {
    const lock = {
      packages: {
        '': { name: 'app' },
        'node_modules/react': { version: '19.3.1' },
        'node_modules/vite': { version: '8.4.1', dev: true },
        'node_modules/scheduler': { version: '0.27.0', devOptional: true },
        'node_modules/react-markdown/node_modules/x': { version: '1.0.0' },
      },
    }
    expect(productionPackages(lock)).toEqual([
      { name: 'react', version: '19.3.1', path: 'node_modules/react' },
      { name: 'scheduler', version: '0.27.0', path: 'node_modules/scheduler' },
      { name: 'x', version: '1.0.0', path: 'node_modules/react-markdown/node_modules/x' },
    ])
  })
})

describe('checkLicense', () => {
  it('aceita licenças conhecidas, inclusive expressões OR', () => {
    expect(checkLicense('MIT')).toBe('MIT')
    expect(checkLicense('(MIT OR Apache-2.0)')).toBe('(MIT OR Apache-2.0)')
    expect(checkLicense({ type: 'MIT', url: 'x' })).toBe('MIT')
  })

  it('rejeita licença ausente, desconhecida ou não permitida', () => {
    expect(() => checkLicense(undefined)).toThrow(/sem licença/)
    expect(() => checkLicense('SEE LICENSE IN LICENSE.txt')).toThrow(/não reconhecida/)
    expect(() => checkLicense('GPL-3.0')).toThrow(/não reconhecida/)
    expect(() => checkLicense('MIT AND GPL-3.0')).toThrow(/não reconhecida/)
  })
})

describe('buildNotices', () => {
  it('lista cada componente com versão e licença, e falha com licença desconhecida', () => {
    const md = buildNotices([
      { name: 'react', version: '19.3.1', license: 'MIT' },
      { name: 'whisper.cpp', version: '1.9.6', license: 'MIT', note: 'motor' },
    ])
    expect(md).toContain('# Third-party notices')
    expect(md).toContain('- react 19.3.1: MIT')
    expect(md).toContain('- whisper.cpp 1.9.6: MIT (motor)')
    expect(() => buildNotices([{ name: 'x', version: '1.0.0', license: undefined }])).toThrow(/x@1\.0\.0/)
  })
})
