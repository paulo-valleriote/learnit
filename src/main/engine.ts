import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import { wavFromSamples } from '../shared/wav'

// Spec, seção 6 (Motor): processo separado, porta e segredo sorteados a cada subida, threads informadas,
// idioma fixo em português e aquecimento antes do primeiro trecho.
export interface EngineOptions {
  command: string
  /** Vêm antes dos argumentos do motor (ex.: o script do motor falso nos testes). */
  prefixArgs?: string[]
  env?: NodeJS.ProcessEnv
  model: string
  threads: number
  log?: (event: string, fields: Record<string, unknown>) => void
  readyTimeoutMs?: number
  inferenceTimeoutMs?: number
  /** Arquivo com o PID do motor em uso; um motor órfão de uma queda anterior é encerrado na subida. */
  pidFile?: string
  /** Confere se um PID ainda é um whisper-server (padrão: Windows, pelo nome da imagem). */
  identify?: (pid: number) => Promise<boolean>
}

export interface Engine {
  /** Sobe o motor se preciso e espera o aquecimento. */
  ensure(): Promise<void>
  /** Transcreve um WAV de 16 kHz; falha derruba o processo para a próxima chamada subir outro. */
  transcribe(wav: Uint8Array): Promise<string>
  stop(): void
}

const LANGUAGE = 'pt'
const SILENCE = wavFromSamples(new Float32Array(16000))

/** No Windows, o PID ainda é o whisper-server? Sem isso, um PID reaproveitado mataria outro programa. */
export async function isWhisperServer(pid: number): Promise<boolean> {
  if (process.platform !== 'win32') return false
  return new Promise((ok) =>
    execFile('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { windowsHide: true }, (error, stdout) =>
      ok(!error && stdout.toLowerCase().includes('"whisper-server.exe"')),
    ),
  )
}

/** Porta livre em 127.0.0.1, sorteada pelo sistema. */
async function freePort(): Promise<number> {
  const server = net.createServer()
  await new Promise<void>((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  const { port } = server.address() as net.AddressInfo
  await new Promise<void>((ok) => server.close(() => ok()))
  return port
}

export function createEngine({
  command,
  prefixArgs = [],
  env,
  model,
  threads,
  log = () => {},
  readyTimeoutMs = 120_000,
  inferenceTimeoutMs = 120_000,
  pidFile,
  identify = isWhisperServer,
}: EngineOptions): Engine {
  let child: ChildProcess | undefined
  let base = ''
  let ready: Promise<void> | undefined

  const kill = () => {
    child?.kill()
    child = undefined
    ready = undefined
  }

  const waitUntilReady = async (process: ChildProcess) => {
    const deadline = Date.now() + readyTimeoutMs
    for (;;) {
      if (process.exitCode !== null) throw Object.assign(new Error('engine exited'), { code: 'engine-exit' })
      try {
        if ((await fetch(`${base}/health`, { signal: AbortSignal.timeout(2000) })).ok) return
      } catch {
        // Ainda não escuta: tenta de novo.
      }
      if (Date.now() > deadline) throw Object.assign(new Error('engine not ready'), { code: 'engine-timeout' })
      await sleep(200)
    }
  }

  // Motor de uma execução que caiu sem encerrar: se o PID ainda for dele, encerra antes de subir outro.
  const reapOrphan = async () => {
    if (!pidFile) return
    let pid: number
    try {
      pid = Number(readFileSync(pidFile, 'utf8'))
    } catch {
      return
    }
    if (Number.isInteger(pid) && pid > 0 && (await identify(pid))) {
      try {
        process.kill(pid)
        log('engine-orphan-killed', {})
      } catch {
        // Já saiu.
      }
    }
    rmSync(pidFile, { force: true })
  }

  const start = async (): Promise<void> => {
    const started = Date.now()
    await reapOrphan()
    const port = await freePort()
    // Segredo novo a cada subida: o caminho dele é a única porta de entrada do motor.
    const secret = randomBytes(24).toString('hex')
    base = `http://127.0.0.1:${port}/${secret}`
    const args = [
      ...prefixArgs,
      '-m',
      model,
      '-l',
      LANGUAGE,
      '-t',
      String(threads),
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '--request-path',
      `/${secret}`,
    ]
    // stdio fechado: nada do motor (que pode ecoar o texto) chega a log ou a disco.
    const process = spawn(command, args, { env, stdio: 'ignore', windowsHide: true })
    child = process
    if (pidFile && process.pid) writeFileSync(pidFile, String(process.pid))
    process.once('exit', (code) => {
      if (pidFile) rmSync(pidFile, { force: true })
      if (child !== process) return
      child = undefined
      ready = undefined
      log('engine-exit', { code })
    })
    try {
      await waitUntilReady(process)
      // Aquecimento: o primeiro trecho real não paga a carga. Se falhar, o motor não é dado como pronto.
      await post('/inference', SILENCE, inferenceTimeoutMs)
      log('engine-ready', { ms: Date.now() - started, threads })
    } catch (error) {
      const code = (error as { code?: string }).code ?? 'engine-start'
      log('engine-failed', { code })
      kill()
      throw Object.assign(new Error('engine failed to start'), { code })
    }
  }

  const post = async (route: string, wav: Uint8Array, timeout: number): Promise<string> => {
    const form = new FormData()
    form.set('file', new Blob([wav as Uint8Array<ArrayBuffer>], { type: 'audio/wav' }), 'segment.wav')
    form.set('response_format', 'json')
    form.set('language', LANGUAGE)
    const response = await fetch(`${base}${route}`, { method: 'POST', body: form, signal: AbortSignal.timeout(timeout) })
    if (!response.ok) throw Object.assign(new Error('engine rejected'), { code: `engine-http-${response.status}` })
    const body = (await response.json()) as { text?: unknown }
    return typeof body.text === 'string' ? body.text.trim() : ''
  }

  const ensure = () => {
    ready ??= start()
    return ready
  }

  return {
    ensure,
    async transcribe(wav) {
      await ensure()
      try {
        return await post('/inference', wav, inferenceTimeoutMs)
      } catch (error) {
        // Qualquer falha pode ser um motor travado: derruba, e a próxima chamada sobe outro.
        kill()
        throw error
      }
    },
    stop() {
      kill()
    },
  }
}
