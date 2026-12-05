import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  available,
  checkForUpdate,
  checkNow,
  manualResult,
  isNewer,
  newestRelease,
  RELEASES_API,
  releaseUrl,
  scheduleChecks,
  shouldCheck,
  updateSource,
  type UpdateCheck,
} from './update-check'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 3, 12)

const release = (tag_name: string, draft: boolean) => ({ tag_name, draft, prerelease: true })
const json = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), { status: 200, ...init })

describe('versões', () => {
  it('compara x.y.z numericamente', () => {
    expect(isNewer('0.10.0', '0.9.0')).toBe(true)
    expect(isNewer('0.1.1', '0.1.0')).toBe(true)
    expect(isNewer('0.1.0', '0.1.0')).toBe(false)
    expect(isNewer('0.1.0', '0.2.0')).toBe(false)
  })

  it('escolhe a maior versão publicada; rascunho e tag fora de vX.Y.Z não contam', () => {
    const body = [
      release('v0.1.0', false),
      release('v0.3.0', true),
      { tag_name: 'v0.4.0' },
      release('v0.2.0', false),
      release('nightly', false),
      release('v9.0.0-rc1', false),
    ]
    expect(newestRelease(body)).toBe('0.2.0')
  })

  it('pre-release conta (0.x sai como pre-release)', () => {
    expect(newestRelease([release('v0.1.0', false)])).toBe('0.1.0')
  })

  it.each([undefined, null, 'texto', {}, [null, 1, 'x']])('resposta inesperada não tem versão: %j', (body) => {
    expect(newestRelease(body)).toBeUndefined()
  })
})

describe('intervalo de uma consulta por dia', () => {
  it('desligado nunca consulta', () => {
    expect(shouldCheck(false, undefined, NOW)).toBe(false)
  })

  it('nunca consultado: consulta', () => {
    expect(shouldCheck(true, undefined, NOW)).toBe(true)
  })

  it('dentro de 24 h: não consulta, mesmo reabrindo', () => {
    expect(shouldCheck(true, { at: NOW - DAY + 1 }, NOW)).toBe(false)
  })

  it('passadas 24 h: consulta de novo', () => {
    expect(shouldCheck(true, { at: NOW - DAY }, NOW)).toBe(true)
  })

  it('relógio voltou para trás: consulta e recomeça a contagem', () => {
    expect(shouldCheck(true, { at: NOW + DAY }, NOW)).toBe(true)
  })
})

describe('consulta', () => {
  it('desligado: nenhum pedido', async () => {
    const fetcher = vi.fn()
    expect(await checkForUpdate({ enabled: false, now: NOW, fetcher, source: RELEASES_API })).toBeUndefined()
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('sem origem (build de teste sem override): nenhum pedido', async () => {
    const fetcher = vi.fn()
    expect(await checkForUpdate({ enabled: true, now: NOW, fetcher, source: undefined })).toBeUndefined()
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('dentro do dia: nenhum pedido', async () => {
    const fetcher = vi.fn()
    const last: UpdateCheck = { at: NOW - 1000, latest: '0.1.0' }
    expect(await checkForUpdate({ enabled: true, last, now: NOW, fetcher, source: RELEASES_API })).toBeUndefined()
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('pede a lista de releases uma vez, sem identificação, com tempo limite, e guarda a maior versão', async () => {
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) => json([release('v0.2.0', false), release('v0.1.0', false)]))
    const result = await checkForUpdate({ enabled: true, now: NOW, fetcher, source: RELEASES_API })

    expect(result).toEqual({ at: NOW, latest: '0.2.0' })
    expect(fetcher).toHaveBeenCalledTimes(1)
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(RELEASES_API)
    expect(RELEASES_API.startsWith('https://api.github.com/repos/paulo-valleriote/learnit/releases')).toBe(true)
    expect(init.redirect).toBe('error')
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(init.headers).toEqual({ 'User-Agent': 'learnit', Accept: 'application/vnd.github+json' })
  })

  it('falha de rede: não lança, guarda a tentativa e mantém a última versão vista', async () => {
    const log = vi.fn()
    const fetcher = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    const last: UpdateCheck = { at: NOW - 2 * DAY, latest: '0.2.0' }
    const result = await checkForUpdate({ enabled: true, last, now: NOW, fetcher, source: RELEASES_API, log })

    expect(result).toEqual({ at: NOW, latest: '0.2.0' })
    expect(log).toHaveBeenCalledWith('update-check-failed', { code: 'TypeError' })
  })

  it.each([
    ['status de erro', () => new Response('x', { status: 500 })],
    ['JSON inválido', () => new Response('{ quebrado', { status: 200 })],
    ['corpo grande demais pelo cabeçalho', () => new Response('[]', { status: 200, headers: { 'content-length': String(5 * 1024 * 1024) } })],
    ['corpo grande demais sem cabeçalho', () => new Response('x'.repeat(2 * 1024 * 1024), { status: 200 })],
  ])('%s: falha em silêncio, sem versão nova', async (_, respond) => {
    const fetcher = vi.fn(async () => respond())
    const result = await checkForUpdate({ enabled: true, now: NOW, fetcher, source: RELEASES_API })
    expect(result).toEqual({ at: NOW, latest: undefined })
  })
})

describe('aviso', () => {
  const current = '0.1.0'

  it('sem versão nova, ou desligado, não há aviso', () => {
    expect(available(true, { at: NOW, latest: '0.1.0' }, current)).toBeUndefined()
    expect(available(true, { at: NOW }, current)).toBeUndefined()
    expect(available(false, { at: NOW, latest: '0.2.0' }, current)).toBeUndefined()
  })

  it('versão nova: o link é montado para o repositório do projeto', () => {
    expect(available(true, { at: NOW, latest: '0.2.0' }, current)).toEqual({
      version: '0.2.0',
      url: 'https://github.com/paulo-valleriote/learnit/releases/tag/v0.2.0',
    })
    expect(releaseUrl('0.2.0')).toBe('https://github.com/paulo-valleriote/learnit/releases/tag/v0.2.0')
  })
})

describe('origem da consulta', () => {
  it('fora do build de teste, é o GitHub do projeto', () => {
    expect(updateSource({})).toBe(RELEASES_API)
  })
})

describe('consulta a pedido', () => {
  const ask = async (fetcher: () => Promise<Response>, last?: UpdateCheck) =>
    manualResult(await checkNow({ last, now: NOW, fetcher, source: RELEASES_API }), '0.1.0')

  it('ignora o intervalo de um dia', async () => {
    const result = await ask(async () => json([release('v0.2.0', false)]), { at: NOW - 1000, latest: '0.1.0' })
    expect(result).toEqual({ status: 'available', version: '0.2.0', url: releaseUrl('0.2.0') })
  })

  it('sem versão nova: em dia', async () => {
    expect(await ask(async () => json([release('v0.1.0', false)]))).toEqual({ status: 'current' })
  })

  it.each([
    ['erro de rede ou status', async () => new Response('x', { status: 500 })],
    ['resposta sem nenhuma versão', async () => json([])],
  ])('%s: diz que falhou, mesmo com uma versão nova já vista', async (_, respond) => {
    expect(await ask(respond, { at: NOW, latest: '0.2.0' })).toEqual({ status: 'failed' })
  })
})

describe('consulta com o app aberto', () => {
  const HOUR = DAY / 24
  beforeEach(() => void vi.useFakeTimers({ now: NOW }))
  afterEach(() => void vi.useRealTimers())

  // Liga o agendamento à consulta de verdade, guardando o estado como o processo principal faz.
  const open = (last?: UpdateCheck) => {
    let enabled = true
    const fetcher = vi.fn(async () => json([release('v0.2.0', false)]))
    scheduleChecks(async () => {
      last = (await checkForUpdate({ enabled, last, now: Date.now(), fetcher, source: RELEASES_API })) ?? last
    }, vi.fn())
    return { fetcher, disable: () => void (enabled = false) }
  }

  it('consulta ao abrir e depois só quando passa um dia', async () => {
    const { fetcher } = open()
    await vi.advanceTimersByTimeAsync(0)
    expect(fetcher).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(DAY - HOUR)
    expect(fetcher).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(HOUR)
    expect(fetcher).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(DAY)
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it('aberto dentro do dia: consulta quando o dia vence, sem reabrir', async () => {
    const { fetcher } = open({ at: NOW - DAY + 2 * HOUR })
    await vi.advanceTimersByTimeAsync(HOUR)
    expect(fetcher).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(HOUR)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('desligada com o app aberto: não consulta mais', async () => {
    const { fetcher, disable } = open()
    await vi.advanceTimersByTimeAsync(0)
    disable()
    await vi.advanceTimersByTimeAsync(3 * DAY)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('uma consulta que lança não para as seguintes', async () => {
    const onError = vi.fn()
    const check = vi.fn(async () => {
      throw new Error('disk full')
    })
    scheduleChecks(check, onError)
    await vi.advanceTimersByTimeAsync(HOUR)
    expect(check).toHaveBeenCalledTimes(2)
    expect(onError).toHaveBeenCalledTimes(2)
  })
})
