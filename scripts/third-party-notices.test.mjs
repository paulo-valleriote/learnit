import { describe, expect, it } from 'vitest'
import { buildNotices, checkLicense, licenseFileNames, productionPackages, requireTexts } from './third-party-notices.mjs'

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

describe('licenseFileNames', () => {
  it('reconhece LICENSE, LICENCE, COPYING e NOTICE em suas variantes', () => {
    expect(licenseFileNames(['index.js', 'LICENSE', 'license.md', 'LICENSE-MIT', 'NOTICE', 'COPYING.txt', 'README.md'])).toEqual([
      'COPYING.txt',
      'LICENSE',
      'LICENSE-MIT',
      'NOTICE',
      'license.md',
    ].sort())
  })
})

describe('requireTexts', () => {
  it('pacote sem arquivo de licença quebra o build', () => {
    expect(() => requireTexts({ name: 'x', version: '1.0.0', texts: [] })).toThrow(/x@1\.0\.0: sem texto de licença/)
  })

  it('texto sem aviso de copyright quebra o build', () => {
    const c = { name: 'x', version: '1.0.0', texts: [{ file: 'LICENSE', text: 'MIT License\nPermission is granted' }] }
    expect(() => requireTexts(c)).toThrow(/x@1\.0\.0: sem aviso de copyright/)
  })

  it('exceção explícita dispensa o texto só quando tem motivo', () => {
    const c = { name: 'x', version: '1.0.0', texts: [], exception: 'texto fica com o fornecedor: motivo' }
    expect(requireTexts(c)).toBe(c)
  })

  it('aceita texto com copyright', () => {
    const c = { name: 'x', version: '1.0.0', texts: [{ file: 'LICENSE', text: 'Copyright (c) 2026 Someone' }] }
    expect(requireTexts(c)).toBe(c)
  })
})

describe('buildNotices', () => {
  it('lista cada componente com versão, licença, aviso e texto completo', () => {
    const md = buildNotices([
      { name: 'react', version: '19.3.1', license: 'MIT', texts: [{ file: 'LICENSE', text: 'Copyright (c) Meta\nMIT text' }] },
      { name: 'whisper.cpp', version: '1.9.6', license: 'MIT', note: 'transcription engine', texts: [{ file: 'LICENSE-whisper.cpp.txt', text: 'Copyright (c) 2023 ggml\nMIT text' }] },
    ])
    expect(md).toContain('# Third-party notices')
    expect(md).toContain('- react 19.3.1: MIT')
    expect(md).toContain('- whisper.cpp 1.9.6: MIT (transcription engine)')
    expect(md).toContain('Copyright (c) Meta')
    expect(md).toContain('Copyright (c) 2023 ggml')
    expect(() => buildNotices([{ name: 'x', version: '1.0.0', license: undefined, texts: [] }])).toThrow(/x@1\.0\.0/)
  })
})
