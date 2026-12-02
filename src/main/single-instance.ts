import type { App, BrowserWindow } from 'electron'

/** Devolve `false` quando já há uma instância aberta; esta então encerra. */
export function claimSingleInstance(app: App, getWindow: () => BrowserWindow | undefined): boolean {
  if (!app.requestSingleInstanceLock()) {
    app.quit()
    return false
  }
  app.on('second-instance', () => {
    const window = getWindow()
    if (!window) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  })
  return true
}
