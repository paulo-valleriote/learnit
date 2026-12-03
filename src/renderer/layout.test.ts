import { describe, expect, it } from 'vitest'
import { drawersFor } from './layout'

// Spec, seção 4: Assuntos vira gaveta abaixo de 900 px; Notas abaixo de 720 px; Avisos abaixo de 1180 px.
describe('gavetas por largura da janela', () => {
  it.each([
    [1280, { subjects: false, notes: false, flags: false }],
    [1180, { subjects: false, notes: false, flags: false }],
    [1179, { subjects: false, notes: false, flags: true }],
    [900, { subjects: false, notes: false, flags: true }],
    [899, { subjects: true, notes: false, flags: true }],
    [720, { subjects: true, notes: false, flags: true }],
    [719, { subjects: true, notes: true, flags: true }],
    [640, { subjects: true, notes: true, flags: true }],
  ])('largura %i', (width, expected) => {
    expect(drawersFor(width)).toEqual(expected)
  })
})
