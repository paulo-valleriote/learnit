import { resolve, sep } from 'node:path'
import type { Session, WebContents, WebPreferences } from 'electron'

// Política da spec, seção 10: nada é executado ou requisitado fora do app.
export const APP_SCHEME = 'app'
const APP_HOST = 'learnit'
export const APP_URL = `${APP_SCHEME}://${APP_HOST}/index.html`

export const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'"

export function secureWebPreferences(preload: string): WebPreferences {
  return { preload, contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false }
}

export function lockContents(contents: WebContents): void {
  const deny = (event: { preventDefault(): void }) => event.preventDefault()
  contents.on('will-navigate', deny)
  contents.on('will-redirect', deny)
  contents.on('will-attach-webview', deny)
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
}

export function isAppUrl(url: string): boolean {
  const parsed = URL.parse(url)
  return parsed?.protocol === `${APP_SCHEME}:` && parsed.host === APP_HOST
}

export function applySessionPolicy(session: Session, isMainWindow: (contents: WebContents) => boolean): void {
  session.webRequest.onBeforeRequest(({ url }, callback) => {
    callback({ cancel: !(isAppUrl(url) || url.startsWith('data:')) })
  })

  // A única permissão é o microfone, e só na janela principal.
  const allows = (contents: WebContents | null, permission: string, origin: string, media: readonly string[]) =>
    permission === 'media' &&
    contents !== null &&
    isMainWindow(contents) &&
    isAppUrl(origin) &&
    media.length === 1 &&
    media[0] === 'audio'
  // Tela cheia da apresentação (spec, seção 9): só a janela principal, pedida pelo app.
  const fullscreen = (contents: WebContents | null, origin: string) =>
    contents !== null && isMainWindow(contents) && isAppUrl(origin)

  session.setPermissionRequestHandler((contents, permission, callback, details) => {
    const media = 'mediaTypes' in details ? (details.mediaTypes ?? []) : []
    if (permission === 'fullscreen') return callback(fullscreen(contents, details.requestingUrl))
    callback(allows(contents, permission, details.requestingUrl, media))
  })
  session.setPermissionCheckHandler((contents, permission, origin, details) =>
    permission === 'fullscreen'
      ? fullscreen(contents, origin)
      : allows(contents, permission, origin, details.mediaType ? [details.mediaType] : []),
  )
  session.setDevicePermissionHandler(() => false)
}

export function resolveAsset(root: string, url: string): string | null {
  if (!isAppUrl(url)) return null
  let path: string
  try {
    path = decodeURIComponent(new URL(url).pathname)
  } catch {
    return null
  }
  const file = resolve(root, `.${path.replaceAll('\\', '/')}`)
  return file.startsWith(resolve(root) + sep) ? file : null
}
