// Aviso de versão nova (spec, seções 4 e 13): consulta as releases publicadas 1 vez por dia,
// ao abrir ou com o app aberto, e quando a pessoa pede.
// A consulta automática falha em silêncio; o link é montado aqui, a partir da versão validada, nunca vindo da resposta.
import type { ManualCheck } from '../shared/api'
import { errorCode, type LogFields } from './log'

export const REPO = 'paulo-valleriote/learnit'
// Lista de releases (inclui pre-release, mas não rascunho). Sem identificação: o pedido não leva conta nem cookie.
export const RELEASES_API = `https://api.github.com/repos/${REPO}/releases?per_page=10`
const RELEASE_PAGE = `https://github.com/${REPO}/releases/tag/`
const DAY_MS = 24 * 60 * 60 * 1000
const TICK_MS = 60 * 60 * 1000
const TIMEOUT_MS = 10_000
const MAX_BYTES = 1024 * 1024
const TAG = /^v(\d+\.\d+\.\d+)$/

declare const __E2E__: boolean

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>

/** Última consulta: quando foi (mesmo se falhou) e a maior versão publicada vista. */
export interface UpdateCheck {
  at: number
  latest?: string
}

export interface Notice {
  version: string
  url: string
}

/** Origem da consulta. No build de teste, só com `LEARNIT_UPDATES_URL` (servidor local); sem ele, nada é pedido. */
export function updateSource(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (typeof __E2E__ !== 'undefined' && __E2E__) return env.LEARNIT_UPDATES_URL
  return RELEASES_API
}

/** `candidate` é mais nova que `current`; ambas são `x.y.z`. */
export function isNewer(candidate: string, current: string): boolean {
  const a = candidate.split('.').map(Number)
  const b = current.split('.').map(Number)
  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) return a[index]! > b[index]!
  }
  return false
}

/** Maior versão entre as releases não rascunho com tag `vX.Y.Z`; `undefined` se a resposta não serve. */
export function newestRelease(body: unknown): string | undefined {
  if (!Array.isArray(body)) return undefined
  let newest: string | undefined
  for (const item of body) {
    const { tag_name, draft } = (item ?? {}) as { tag_name?: unknown; draft?: unknown }
    if (draft !== false || typeof tag_name !== 'string') continue
    const match = TAG.exec(tag_name)
    if (!match) continue
    const version = match[1]!
    if (newest === undefined || isNewer(version, newest)) newest = version
  }
  return newest
}

export function shouldCheck(enabled: boolean, last: UpdateCheck | undefined, now: number): boolean {
  if (!enabled) return false
  if (last === undefined) return true
  return now < last.at || now - last.at >= DAY_MS
}

export function releaseUrl(version: string): string {
  return `${RELEASE_PAGE}v${version}`
}

/** Aviso para mostrar: só se a verificação estiver ligada e a versão guardada for mais nova que a instalada. */
export function available(enabled: boolean, check: UpdateCheck | undefined, current: string): Notice | undefined {
  if (!enabled || check?.latest === undefined || !isNewer(check.latest, current)) return undefined
  return { version: check.latest, url: releaseUrl(check.latest) }
}

/** Lê o corpo até `max` bytes; passou disso, cancela e falha. */
async function readLimited(response: Response, max: number): Promise<string> {
  if (Number(response.headers.get('content-length')) > max) {
    await response.body?.cancel()
    throw new Error('Response too large')
  }
  const reader = response.body?.getReader()
  if (!reader) return ''
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await reader.cancel()
      throw new Error('Response too large')
    }
    chunks.push(value)
  }
  return new TextDecoder().decode(Buffer.concat(chunks))
}

async function fetchNewest(fetcher: Fetcher, source: string): Promise<string | undefined> {
  const response = await fetcher(source, {
    headers: { 'User-Agent': 'learnit', Accept: 'application/vnd.github+json' },
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return newestRelease(JSON.parse(await readLimited(response, MAX_BYTES)))
}

export interface CheckOptions {
  enabled: boolean
  last?: UpdateCheck
  now: number
  fetcher: Fetcher
  /** Ausente: nenhum pedido. */
  source?: string
  log?: (event: string, fields?: LogFields) => void
}

/** Consulta já, sem olhar o intervalo; `failed` quando não deu para saber qual é a última versão. Nunca lança. */
export async function checkNow({ last, now, fetcher, source, log }: Omit<CheckOptions, 'enabled'>): Promise<{ check: UpdateCheck; failed: boolean }> {
  try {
    if (source === undefined) throw new Error('No update source')
    const latest = await fetchNewest(fetcher, source)
    return { check: { at: now, latest }, failed: latest === undefined }
  } catch (error) {
    log?.('update-check-failed', { code: errorCode(error) })
    // A tentativa conta: falhar não faz consultar de novo a cada abertura.
    return { check: { at: now, latest: last?.latest }, failed: true }
  }
}

/** Faz a consulta se for devida e devolve o novo estado para guardar; `undefined` se não consultou. Nunca lança. */
export async function checkForUpdate({ enabled, ...options }: CheckOptions): Promise<UpdateCheck | undefined> {
  if (options.source === undefined || !shouldCheck(enabled, options.last, options.now)) return undefined
  return (await checkNow(options)).check
}

/**
 * Chama `check` já e de hora em hora; é `check` que decide se passou um dia.
 * A hora curta também cobre o PC que ficou suspenso.
 */
export function scheduleChecks(check: () => Promise<void>, onError: (error: unknown) => void): void {
  const run = () => void check().catch(onError)
  run()
  setInterval(run, TICK_MS)
}

/** Resposta ao pedido da pessoa; vale mesmo com a verificação automática desligada. */
export function manualResult({ check, failed }: { check: UpdateCheck; failed: boolean }, current: string): ManualCheck {
  if (failed) return { status: 'failed' }
  const notice = available(true, check, current)
  return notice ? { status: 'available', ...notice } : { status: 'current' }
}
