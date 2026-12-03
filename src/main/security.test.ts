import { join, resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { applySessionPolicy, CSP, lockContents, resolveAsset, secureWebPreferences } from './security'

describe('política de janelas (spec, seção 10)', () => {
  it('usa exatamente a CSP da spec', () => {
    expect(CSP).toBe(
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'",
    )
  })

  it('isola o conteúdo da página do Node', () => {
    expect(secureWebPreferences('/p/preload.js')).toMatchObject({
      preload: '/p/preload.js',
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
    })
  })

  it('nega navegação, redirecionamento, janela nova e webview', () => {
    const handlers = new Map<string, (event: { preventDefault(): void }) => void>()
    let openHandler: (() => { action: string }) | undefined
    lockContents({
      on: (name: string, handler: never) => handlers.set(name, handler),
      setWindowOpenHandler: (handler: () => { action: string }) => (openHandler = handler),
    } as never)

    for (const name of ['will-navigate', 'will-redirect', 'will-attach-webview']) {
      const preventDefault = vi.fn()
      handlers.get(name)?.({ preventDefault })
      expect(preventDefault, name).toHaveBeenCalled()
    }
    expect(openHandler?.()).toEqual({ action: 'deny' })
  })
})

function fakeSession(mainWindow: object) {
  const hooks: Record<string, any> = {}
  const session = {
    webRequest: { onBeforeRequest: (h: unknown) => (hooks.request = h) },
    setPermissionRequestHandler: (h: unknown) => (hooks.ask = h),
    setPermissionCheckHandler: (h: unknown) => (hooks.check = h),
    setDevicePermissionHandler: (h: unknown) => (hooks.device = h),
  }
  applySessionPolicy(session as never, (contents) => contents === mainWindow)

  return {
    cancels(url: string): boolean {
      let cancel: boolean | undefined
      hooks.request({ url }, (response: { cancel?: boolean }) => (cancel = response.cancel ?? false))
      return cancel!
    },
    grants(contents: object, permission: string, details: object): boolean {
      let granted: boolean | undefined
      hooks.ask(contents, permission, (value: boolean) => (granted = value), details)
      return granted!
    },
    checks: (contents: object | null, permission: string, origin: string, details: object): boolean =>
      hooks.check(contents, permission, origin, details),
    device: (): boolean => hooks.device({}),
  }
}

describe('política de sessão', () => {
  const main = {}
  const session = fakeSession(main)
  const microphone = { requestingUrl: 'app://learnit/index.html', mediaTypes: ['audio'] }

  it('só deixa passar o que é do app', () => {
    expect(session.cancels('app://learnit/assets/a.js')).toBe(false)
    expect(session.cancels('data:image/png;base64,AAAA')).toBe(false)
    for (const url of ['https://example.com/', 'http://127.0.0.1:8080/', 'file:///C:/x', 'app://outro/a', 'wss://x']) {
      expect(session.cancels(url), url).toBe(true)
    }
  })

  it('concede o microfone só à janela principal', () => {
    expect(session.grants(main, 'media', microphone)).toBe(true)
    expect(session.grants({}, 'media', microphone)).toBe(false)
    expect(session.checks(main, 'media', 'app://learnit/', { mediaType: 'audio' })).toBe(true)
    expect(session.checks({}, 'media', 'app://learnit/', { mediaType: 'audio' })).toBe(false)
    expect(session.checks(null, 'media', 'app://learnit/', { mediaType: 'audio' })).toBe(false)
  })

  it('tela cheia só na janela principal, vinda do app', () => {
    const app = { requestingUrl: 'app://learnit/index.html' }
    expect(session.grants(main, 'fullscreen', app)).toBe(true)
    expect(session.grants({}, 'fullscreen', app)).toBe(false)
    expect(session.grants(main, 'fullscreen', { requestingUrl: 'https://example.com/' })).toBe(false)
    expect(session.checks(main, 'fullscreen', 'app://learnit/', {})).toBe(true)
    expect(session.checks({}, 'fullscreen', 'app://learnit/', {})).toBe(false)
  })

  it('nega câmera, outras permissões, outras origens e dispositivos', () => {
    expect(session.grants(main, 'media', { ...microphone, mediaTypes: ['audio', 'video'] })).toBe(false)
    expect(session.grants(main, 'media', { ...microphone, mediaTypes: [] })).toBe(false)
    expect(session.grants(main, 'geolocation', microphone)).toBe(false)
    expect(session.grants(main, 'media', { ...microphone, requestingUrl: 'https://example.com/' })).toBe(false)
    expect(session.checks(main, 'media', 'app://learnit/', { mediaType: 'video' })).toBe(false)
    expect(session.checks(main, 'notifications', 'app://learnit/', {})).toBe(false)
    expect(session.device()).toBe(false)
  })
})

describe('arquivos servidos ao app', () => {
  const root = resolve('/app/renderer')

  it('entrega o que está na pasta da interface', () => {
    expect(resolveAsset(root, 'app://learnit/index.html')).toBe(join(root, 'index.html'))
    expect(resolveAsset(root, 'app://learnit/assets/a.js')).toBe(join(root, 'assets', 'a.js'))
  })

  it('recusa outra origem e qualquer saída da pasta', () => {
    for (const url of [
      'app://outro/index.html',
      'https://learnit/index.html',
      'app://learnit/..%2f..%2fsegredo',
      'app://learnit/..%5c..%5csegredo',
      'app://learnit/%E0%A4%A',
      'app://learnit/',
    ]) {
      expect(resolveAsset(root, url), url).toBeNull()
    }
  })
})
