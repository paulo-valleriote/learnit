import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ModelState } from '../shared/api'
import { errorCode } from './log'

// Spec, seções 6 e 13. Origem: API do Hugging Face para ggerganov/whisper.cpp, arquivo
// ggml-medium-q5_0.bin, revisão 5359861c739e955e79d9a303bcbc70fb988958b1 (lfs.oid e lfs.size, em 2026-12-02).
// Licença do repositório: MIT (cardData.license).
export const MODEL: ModelInfo = {
  file: 'ggml-medium-q5_0.bin',
  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-medium-q5_0.bin',
  size: 539212467,
  sha256: '19fea4b380c3a618ec4723c3eef2eb785ffba0d0538cf43f8f235e7b3b34220f',
}

export interface ModelInfo {
  file: string
  url: string
  /** Bytes exatos do arquivo. */
  size: number
  /** SHA-256 em hexadecimal minúsculo. */
  sha256: string
}

export type Check = (url: URL) => void
type Fetcher = (url: string, init: RequestInit) => Promise<Response>

const MAX_REDIRECTS = 5

/** Só https, e só para o Hugging Face e o CDN dele (`*.hf.co`). Confere cada redirecionamento. */
export function checkSource(url: URL): void {
  const { hostname, protocol } = url
  const trusted = hostname === 'huggingface.co' || hostname.endsWith('.hf.co')
  if (protocol !== 'https:' || !trusted) throw new Error('Untrusted model source')
}

function failure(code: string, message: string): Error {
  return Object.assign(new Error(message), { code })
}

async function sizeOf(file: string): Promise<number> {
  try {
    return (await stat(file)).size
  } catch {
    return 0
  }
}

async function digest(file: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

/** Abre a resposta seguindo redirecionamentos só para origens confiáveis. */
async function request(
  source: string,
  offset: number,
  fetcher: Fetcher,
  check: Check,
  signal: AbortSignal,
): Promise<Response> {
  let url = new URL(source)
  for (let hops = 0; ; hops++) {
    check(url)
    const headers: Record<string, string> = offset > 0 ? { Range: `bytes=${offset}-` } : {}
    const response = await fetcher(url.href, { redirect: 'manual', headers, signal })
    const location = response.headers.get('location')
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel()
      if (hops >= MAX_REDIRECTS) throw failure('redirects', 'Too many redirects')
      url = new URL(location, url)
      continue
    }
    return response
  }
}

export interface DownloadOptions {
  dir: string
  model: ModelInfo
  signal: AbortSignal
  onProgress: (received: number, total: number) => void
  fetcher?: Fetcher
  check?: Check
}

/**
 * Baixa o modelo para `<dir>/<file>.part`, retomando se já houver parte, e só o põe no lugar
 * final depois de conferir tamanho e SHA-256. Cancelar (ou cair) deixa a parte para retomar.
 */
export async function download({
  dir,
  model,
  signal,
  onProgress,
  fetcher = fetch,
  check = checkSource,
}: DownloadOptions): Promise<void> {
  await mkdir(dir, { recursive: true })
  const part = join(dir, `${model.file}.part`)
  const final = join(dir, model.file)

  let offset = await sizeOf(part)
  if (offset > model.size) {
    await rm(part, { force: true })
    offset = 0
  }
  if (offset < model.size) {
    const response = await request(model.url, offset, fetcher, check, signal)
    if (response.status === 416) {
      await rm(part, { force: true })
      throw failure('range', 'Range not satisfiable')
    }
    if (response.status !== 200 && response.status !== 206) throw failure(`http-${response.status}`, 'Bad status')
    if (!response.body) throw failure('empty', 'Empty response')
    // Servidor que ignora Range manda tudo de novo: recomeça do zero.
    if (response.status === 200) offset = 0
    let received = offset
    const counter = new Transform({
      transform(chunk: Buffer, _, done) {
        received += chunk.length
        onProgress(received, model.size)
        done(null, chunk)
      },
    })
    await pipeline(
      Readable.fromWeb(response.body as never),
      counter,
      createWriteStream(part, { flags: offset > 0 ? 'a' : 'w' }),
      { signal },
    )
  }

  const complete = (await sizeOf(part)) === model.size
  if (!complete || (await digest(part)) !== model.sha256) {
    await rm(part, { force: true })
    throw failure('integrity', 'Integrity check failed')
  }
  await rename(part, final)
}

const FRIENDLY = {
  integrity: 'The file did not pass the checksum and was discarded. Try again.',
  network: 'Download failed. Check the connection and try again.',
}

export interface ModelManagerOptions {
  dir: string
  model: ModelInfo
  emit: (state: ModelState) => void
  log?: (event: string, fields: Record<string, unknown>) => void
  fetcher?: Fetcher
  check?: Check
}

/** Um download por vez; o estado vai para `emit` (throttled) e pode ser lido a qualquer hora. */
export function createModelManager({ dir, model, emit, log, fetcher, check }: ModelManagerOptions) {
  let current: AbortController | undefined
  let lastError: string | undefined
  let received = 0
  let lastEmit = 0

  const onDisk = async (): Promise<ModelState> => {
    const total = model.size
    if ((await sizeOf(join(dir, model.file))) === total) return { status: 'ready', received: total, total, error: lastError }
    const partial = await sizeOf(join(dir, `${model.file}.part`))
    return { status: partial > 0 ? 'partial' : 'missing', received: partial, total, error: lastError }
  }

  return {
    async get(): Promise<ModelState> {
      if (current) return { status: 'downloading', received, total: model.size, error: lastError }
      return onDisk()
    },

    /** Começa ou retoma; não espera o fim. Erros chegam pelo `emit`. */
    async start(): Promise<void> {
      if (current) return
      const controller = new AbortController()
      current = controller
      if ((await onDisk()).status === 'ready') {
        current = undefined
        return
      }
      lastError = undefined
      received = await sizeOf(join(dir, `${model.file}.part`))
      emit({ status: 'downloading', received, total: model.size })
      void (async () => {
        try {
          await download({
            dir,
            model,
            signal: controller.signal,
            fetcher,
            check,
            onProgress: (bytes) => {
              received = bytes
              const now = Date.now()
              if (now - lastEmit < 250) return
              lastEmit = now
              emit({ status: 'downloading', received, total: model.size })
            },
          })
          log?.('model-ready', {})
        } catch (error) {
          // Cancelar não é falha: a parte fica para retomar.
          if (!controller.signal.aborted) {
            const code = errorCode(error)
            lastError = code === 'integrity' ? FRIENDLY.integrity : FRIENDLY.network
            log?.('model-failed', { code })
          }
        } finally {
          current = undefined
          emit(await onDisk())
        }
      })()
    },

    cancel(): void {
      current?.abort()
    },
  }
}
