import { createHash, randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { checkSource, createModelManager, describeFailure, download, type ModelInfo } from './model'

// Servidor local falso: o modelo real nunca é baixado em teste.
const payload = randomBytes(64 * 1024)
const sha256 = createHash('sha256').update(payload).digest('hex')

let server: Server
let base: string
let dir: string
let hits: { url: string; range?: string }[]
// Quanto mandar antes de travar (para simular rede parada); `undefined` manda tudo.
let cutAt: number | undefined
let serve: (url: string, range: string | undefined) => 'hang' | { status: number; body: Buffer; headers?: Record<string, string> } | undefined

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'learnit-model-'))
  hits = []
  cutAt = undefined
  serve = () => undefined
  server = createServer((req, res) => {
    const range = req.headers.range
    hits.push({ url: req.url ?? '', range })
    const custom = serve(req.url ?? '', range)
    // Não responde nunca: conexão parada antes dos cabeçalhos.
    if (custom === 'hang') return
    if (custom) {
      res.writeHead(custom.status, custom.headers ?? {})
      res.end(custom.body)
      return
    }
    let status = 200
    let body = payload
    const match = /^bytes=(\d+)-$/.exec(range ?? '')
    if (match) {
      status = 206
      body = payload.subarray(Number(match[1]))
    }
    const headers: Record<string, number | string> = { 'Content-Length': body.length }
    if (status === 206) headers['Content-Range'] = `bytes ${match![1]}-${payload.length - 1}/${payload.length}`
    res.writeHead(status, headers)
    // Manda só o começo e segura a conexão aberta, como uma rede parada.
    if (cutAt !== undefined) {
      res.write(body.subarray(0, cutAt))
      return
    }
    res.end(body)
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterEach(async () => {
  server.closeAllConnections()
  await new Promise<void>((done) => server.close(() => done()))
  rmSync(dir, { recursive: true, force: true })
})

// No teste, só o endereço local é aceito; a política real está em `checkSource`.
const localOnly = (url: URL) => {
  if (url.hostname !== '127.0.0.1') throw new Error('Untrusted model source')
}

const model = (): ModelInfo => ({ file: 'test.bin', url: `${base}/model.bin`, size: payload.length, sha256 })
const partPath = () => join(dir, 'test.bin.part')
const finalPath = () => join(dir, 'test.bin')

describe('origem do modelo', () => {
  it.each([
    'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-medium-q5_0.bin',
    'https://us.aws.cdn.hf.co/xet-bridge-us/some/path',
  ])('aceita https no Hugging Face e no CDN: %s', (url) => {
    expect(() => checkSource(new URL(url))).not.toThrow()
  })

  it.each([
    ['http', 'http://huggingface.co/ggerganov/whisper.cpp/resolve/main/x.bin'],
    ['outro domínio', 'https://example.com/x.bin'],
    ['sufixo enganoso', 'https://huggingface.co.example.com/x.bin'],
    ['domínio parecido', 'https://evilhf.co/x.bin'],
  ])('recusa %s', (_, url) => {
    expect(() => checkSource(new URL(url))).toThrow('Untrusted model source')
  })
})

describe('download', () => {
  it('baixa, confere tamanho e SHA-256 e só então põe o arquivo no lugar', async () => {
    const progress: number[] = []
    await download({ dir, model: model(), check: localOnly, signal: new AbortController().signal, onProgress: (r) => progress.push(r) })
    expect(readFileSync(finalPath()).equals(payload)).toBe(true)
    expect(existsSync(partPath())).toBe(false)
    expect(progress.at(-1)).toBe(payload.length)
  })

  it('retoma de onde parou, com Range, quando há um .part', async () => {
    const half = payload.subarray(0, 20_000)
    writeFileSync(partPath(), half)
    await download({ dir, model: model(), check: localOnly, signal: new AbortController().signal, onProgress: () => {} })
    expect(hits[0]?.range).toBe('bytes=20000-')
    expect(readFileSync(finalPath()).equals(payload)).toBe(true)
  })

  it('recomeça do zero se o servidor ignorar Range', async () => {
    writeFileSync(partPath(), payload.subarray(0, 20_000))
    serve = (_, range) => (range ? { status: 200, body: payload } : undefined)
    await download({ dir, model: model(), check: localOnly, signal: new AbortController().signal, onProgress: () => {} })
    expect(readFileSync(finalPath()).equals(payload)).toBe(true)
  })

  it('apaga o arquivo e falha quando o hash não confere, sem deixar nada no lugar', async () => {
    const wrong = { ...model(), sha256: '0'.repeat(64) }
    const error = await download({ dir, model: wrong, check: localOnly, signal: new AbortController().signal, onProgress: () => {} }).catch((e) => e)
    expect(error.code).toBe('integrity')
    expect(existsSync(finalPath())).toBe(false)
    expect(existsSync(partPath())).toBe(false)
  })

  it('cancelar guarda o que já chegou para retomar depois', async () => {
    cutAt = 10_000
    const controller = new AbortController()
    const attempt = download({ dir, model: model(), check: localOnly, signal: controller.signal, onProgress: () => {} })
    setTimeout(() => controller.abort(), 200)
    await expect(attempt).rejects.toThrow()
    expect(existsSync(finalPath())).toBe(false)
    expect(statSync(partPath()).size).toBe(10_000)
  })

  it('não segue redirecionamento para origem não confiável', async () => {
    serve = (url) => (url === '/model.bin' ? { status: 302, body: Buffer.alloc(0), headers: { Location: 'https://example.com/x.bin' } } : undefined)
    await expect(
      download({ dir, model: model(), check: localOnly, signal: new AbortController().signal, onProgress: () => {} }),
    ).rejects.toThrow('Untrusted model source')
    expect(hits).toHaveLength(1)
  })

  it('segue redirecionamento para origem confiável', async () => {
    serve = (url) => (url === '/model.bin' ? { status: 302, body: Buffer.alloc(0), headers: { Location: '/moved.bin' } } : undefined)
    await download({ dir, model: model(), check: localOnly, signal: new AbortController().signal, onProgress: () => {} })
    expect(hits.map((hit) => hit.url)).toEqual(['/model.bin', '/moved.bin'])
    expect(readFileSync(finalPath()).equals(payload)).toBe(true)
  })
})

describe('estado do modelo', () => {
  const manager = () =>
    createModelManager({ dir, model: model(), emit: () => {}, check: localOnly })

  it('começa ausente, depois parcial, e pronto quando o arquivo confere', async () => {
    expect((await manager().get()).status).toBe('missing')
    writeFileSync(partPath(), payload.subarray(0, 1000))
    expect(await manager().get()).toMatchObject({ status: 'partial', received: 1000, total: payload.length })
    writeFileSync(finalPath(), payload)
    expect((await manager().get()).status).toBe('ready')
  })

  it('inicia, emite andamento e termina como pronto', async () => {
    const states: string[] = []
    const m = createModelManager({ dir, model: model(), emit: (s) => states.push(s.status), check: localOnly })
    await m.start()
    await waitFor(() => states.at(-1) === 'ready')
    expect(states[0]).toBe('downloading')
    expect(states).toContain('downloading')
  })

  it('ao falhar, mostra a frase de erro e volta ao estado do disco', async () => {
    serve = () => ({ status: 500, body: Buffer.alloc(0) })
    const states: { status: string; error?: string }[] = []
    const m = createModelManager({ dir, model: model(), emit: (s) => states.push(s), check: localOnly })
    await m.start()
    await waitFor(() => states.at(-1)?.status === 'missing')
    expect(states.at(-1)?.error).toBeTruthy()
  })
})

async function waitFor(condition: () => boolean, timeout = 5000): Promise<void> {
  const started = Date.now()
  while (!condition()) {
    if (Date.now() - started > timeout) throw new Error('timeout')
    await new Promise((done) => setTimeout(done, 10))
  }
}

describe('falhas de rede e de disco', () => {
  const signal = () => new AbortController().signal
  const run = (extra: Partial<Parameters<typeof download>[0]> = {}) =>
    download({ dir, model: model(), check: localOnly, signal: signal(), onProgress: () => {}, ...extra })

  it('conexão que não responde desiste no prazo e guarda a parte', async () => {
    writeFileSync(partPath(), payload.subarray(0, 1000))
    serve = () => 'hang'
    const error = await run({ connectMs: 100 }).catch((e) => e)
    expect(error.code).toBe('timeout')
    expect(statSync(partPath()).size).toBe(1000)
  })

  it('transferência parada no meio desiste sem bytes novos e guarda a parte', async () => {
    cutAt = 10_000
    const error = await run({ idleMs: 150 }).catch((e) => e)
    expect(error.code).toBe('timeout')
    expect(statSync(partPath()).size).toBe(10_000)
    expect(existsSync(finalPath())).toBe(false)
  })

  it('corpo que termina limpo, mas curto, é erro de rede que guarda a parte', async () => {
    serve = () => ({ status: 200, body: payload.subarray(0, 30_000) })
    const error = await run().catch((e) => e)
    expect(error.code).toBe('short')
    expect(statSync(partPath()).size).toBe(30_000)
    expect(existsSync(finalPath())).toBe(false)
  })

  it('Content-Range que não começa onde a parte termina é recusado e a parte é apagada', async () => {
    writeFileSync(partPath(), payload.subarray(0, 20_000))
    serve = (_, range) =>
      range
        ? {
            status: 206,
            body: payload.subarray(0, payload.length - 0),
            headers: { 'Content-Range': `bytes 0-${payload.length - 1}/${payload.length}` },
          }
        : undefined
    const error = await run().catch((e) => e)
    expect(error.code).toBe('range')
    expect(existsSync(partPath())).toBe(false)
    expect(existsSync(finalPath())).toBe(false)
  })

  it('cancelar durante a conferência do hash para e guarda a parte', async () => {
    writeFileSync(partPath(), payload)
    const controller = new AbortController()
    controller.abort()
    await expect(run({ signal: controller.signal })).rejects.toThrow()
    expect(statSync(partPath()).size).toBe(payload.length)
    expect(existsSync(finalPath())).toBe(false)
  })

  it('Download logo depois de Cancel não fica parado: a segunda tentativa conclui', async () => {
    const states: { status: string }[] = []
    const m = createModelManager({ dir, model: model(), emit: (s) => states.push(s), check: localOnly })
    await m.start()
    m.cancel()
    await m.start()
    await waitFor(() => states.at(-1)?.status === 'ready')
    expect(existsSync(finalPath())).toBe(true)
  })

  it.each([
    ['ENOSPC', 'Not enough disk space'],
    ['EACCES', "Can't write the model file"],
    ['EPERM', "Can't write the model file"],
    ['ECONNRESET', 'Download failed'],
  ])('mensagem para %s', (code, text) => {
    expect(describeFailure(code)).toContain(text)
  })
})
