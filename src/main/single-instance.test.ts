import { describe, expect, it, vi } from 'vitest'
import { claimSingleInstance } from './single-instance'

function fakeApp(gotLock: boolean) {
  let secondInstance: (() => void) | undefined
  return {
    app: {
      requestSingleInstanceLock: () => gotLock,
      quit: vi.fn(),
      on: (_: string, handler: () => void) => (secondInstance = handler),
    },
    openAgain: () => secondInstance?.(),
  }
}

const fakeWindow = (minimized: boolean) => ({
  isMinimized: () => minimized,
  restore: vi.fn(),
  show: vi.fn(),
  focus: vi.fn(),
})

describe('instância única', () => {
  it('encerra a segunda instância', () => {
    const { app } = fakeApp(false)
    expect(claimSingleInstance(app as never, () => undefined)).toBe(false)
    expect(app.quit).toHaveBeenCalled()
  })

  it('traz a janela existente para a frente, restaurando se minimizada', () => {
    const { app, openAgain } = fakeApp(true)
    const window = fakeWindow(true)
    expect(claimSingleInstance(app as never, () => window as never)).toBe(true)
    openAgain()
    expect(window.restore).toHaveBeenCalled()
    expect(window.show).toHaveBeenCalled()
    expect(window.focus).toHaveBeenCalled()
    expect(app.quit).not.toHaveBeenCalled()
  })

  it('não desfaz a maximização de uma janela que não está minimizada', () => {
    const { app, openAgain } = fakeApp(true)
    const window = fakeWindow(false)
    claimSingleInstance(app as never, () => window as never)
    openAgain()
    expect(window.restore).not.toHaveBeenCalled()
    expect(window.focus).toHaveBeenCalled()
  })
})
