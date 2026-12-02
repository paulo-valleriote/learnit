import { describe, expect, it } from 'vitest'
import { initialWindow } from './window-bounds'

const fullHd = { x: 0, y: 0, width: 1920, height: 1040 }
const second = { x: 1920, y: 0, width: 1920, height: 1040 }

describe('janela (spec, seção 4)', () => {
  it('abre em 1280×800 centralizada, com mínimo de 640×480', () => {
    expect(initialWindow(undefined, [fullHd])).toEqual({
      bounds: { x: 320, y: 120, width: 1280, height: 800 },
      minimum: { width: 640, height: 480 },
      maximized: false,
    })
  })

  it('abre menor quando a tela não comporta', () => {
    expect(initialWindow(undefined, [{ x: 0, y: 0, width: 1024, height: 728 }]).bounds).toEqual({
      x: 0, y: 0, width: 1024, height: 728,
    })
  })

  it('não exige um mínimo maior que a tela', () => {
    expect(initialWindow(undefined, [{ x: 0, y: 0, width: 600, height: 400 }]).minimum).toEqual({
      width: 600, height: 400,
    })
  })

  it('lembra tamanho, posição e maximizada, inclusive em outra tela', () => {
    const saved = { bounds: { x: 2000, y: 50, width: 900, height: 700 }, maximized: true }
    expect(initialWindow(saved, [fullHd, second])).toMatchObject(saved)
  })

  it('volta ao centro quando a posição ficou fora das telas atuais', () => {
    const saved = { bounds: { x: 2000, y: 50, width: 900, height: 700 }, maximized: false }
    expect(initialWindow(saved, [fullHd]).bounds).toEqual({ x: 510, y: 170, width: 900, height: 700 })
  })

  it('volta ao centro quando a barra de título ficou inalcançável', () => {
    const above = { bounds: { x: 100, y: -300, width: 900, height: 700 }, maximized: false }
    expect(initialWindow(above, [fullHd]).bounds).toEqual({ x: 510, y: 170, width: 900, height: 700 })
    const sliver = { bounds: { x: 1900, y: 100, width: 900, height: 700 }, maximized: false }
    expect(initialWindow(sliver, [fullHd]).bounds).toEqual({ x: 510, y: 170, width: 900, height: 700 })
  })
})
