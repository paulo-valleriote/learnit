import { describe, expect, it } from 'vitest'
import { isAutoTitle, preview } from './preview'

describe('isAutoTitle', () => {
  it('reconhece o título de data, também numerado', () => {
    expect(isAutoTitle('2026-12-03 18.52')).toBe(true)
    expect(isAutoTitle('2026-12-03 18.52 (2)')).toBe(true)
    expect(isAutoTitle('2026-12-03 18.52 (conflict)')).toBe(false)
    expect(isAutoTitle('Saga')).toBe(false)
  })
})

describe('preview', () => {
  it('usa a primeira linha com texto, sem a marca de Markdown', () => {
    expect(preview('\n\n## Saga\ncorpo')).toBe('Saga')
    expect(preview('- item')).toBe('item')
    expect(preview('  \n')).toBe('')
    expect(preview('a'.repeat(200))).toHaveLength(80)
  })
})
