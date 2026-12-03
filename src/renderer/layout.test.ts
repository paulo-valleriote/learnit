import { describe, expect, it } from 'vitest'
import { drawersFor } from './layout'

// Spec, seção 4: Assuntos vira gaveta abaixo de 900 px; Notas abaixo de 720 px. Avisos ainda não existe.
describe('gavetas por largura da janela', () => {
  it.each([
    [1280, { subjects: false, notes: false }],
    [1180, { subjects: false, notes: false }],
    [900, { subjects: false, notes: false }],
    [899, { subjects: true, notes: false }],
    [720, { subjects: true, notes: false }],
    [719, { subjects: true, notes: true }],
    [640, { subjects: true, notes: true }],
  ])('largura %i', (width, expected) => {
    expect(drawersFor(width)).toEqual(expected)
  })
})
