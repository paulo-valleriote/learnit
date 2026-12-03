import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { wavFromSamples } from '../shared/wav'
import { createEngine, type Engine } from './engine'

const FIXTURE = join(__dirname, 'fixtures/fake-whisper.mjs')
const speech = wavFromSamples(new Float32Array(1600).fill(0.4))
const silence = wavFromSamples(new Float32Array(1600))

let dir: string
let engines: Engine[]
let logged: string[]

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'learnit-engine-test-'))
  engines = []
  logged = []
})

afterEach(async () => {
  for (const engine of engines) engine.stop()
  await rm(dir, { recursive: true, force: true })
})

function fake(env: Record<string, string> = {}, extra: { prefixArgs?: string[]; command?: string } = {}) {
  const engine = createEngine({
    command: extra.command ?? process.execPath,
    prefixArgs: extra.prefixArgs ?? [FIXTURE],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', FAKE_ARGS_FILE: join(dir, 'args.json'), FAKE_LOG_FILE: join(dir, 'requests.txt'), ...env },
    model: 'modelo.bin',
    threads: 3,
    log: (event, fields) => logged.push(JSON.stringify({ event, ...fields })),
    readyTimeoutMs: 15_000,
    inferenceTimeoutMs: 10_000,
  })
  engines.push(engine)
  return engine
}

const argsOf = async () => JSON.parse(await readFile(join(dir, 'args.json'), 'utf8')) as string[]
const valueOf = (args: string[], name: string) => args[args.indexOf(name) + 1]

describe('motor', () => {
  it('sobe com número de threads, idioma português, porta e segredo sorteados', async () => {
    const first = fake()
    await first.ensure()
    const args = await argsOf()
    expect(valueOf(args, '-t')).toBe('3')
    expect(valueOf(args, '-l')).toBe('pt')
    expect(valueOf(args, '--host')).toBe('127.0.0.1')
    expect(valueOf(args, '--request-path')).toMatch(/^\/[0-9a-f]{48}$/)
    expect(Number(valueOf(args, '--port'))).toBeGreaterThan(0)
  })

  it('sorteia outro segredo e outra porta a cada subida', async () => {
    const seen: string[] = []
    for (let i = 0; i < 2; i++) {
      const engine = fake({ FAKE_ARGS_FILE: join(dir, `args${i}.json`) })
      await engine.ensure()
      const args = JSON.parse(await readFile(join(dir, `args${i}.json`), 'utf8')) as string[]
      seen.push(valueOf(args, '--request-path')!, valueOf(args, '--port')!)
      engine.stop()
    }
    expect(seen[0]).not.toBe(seen[2])
    expect(seen[1]).not.toBe(seen[3])
  })

  it('aquece com silêncio antes do primeiro trecho real', async () => {
    const engine = fake()
    await engine.ensure()
    await engine.transcribe(speech)
    const requests = (await readFile(join(dir, 'requests.txt'), 'utf8')).trim().split('\n')
    expect(requests).toEqual(['silent', 'speech'])
  })

  it('trecho sem fala volta vazio', async () => {
    const engine = fake()
    expect(await engine.transcribe(silence)).toBe('')
  })

  it('trecho com fala volta o texto do motor', async () => {
    const engine = fake()
    expect(await engine.transcribe(speech)).toBe('Trecho 1.')
  })

  it('falha do motor derruba o processo e a próxima chamada sobe outro', async () => {
    const engine = fake({ FAKE_FAILURES: '1' })
    await expect(engine.transcribe(speech)).rejects.toThrow()
    expect(await engine.transcribe(speech)).toBe('Trecho 1.')
    expect(logged.filter((line) => line.includes('engine-ready'))).toHaveLength(2)
  })

  it('motor que não sobe a tempo é recusado com código', async () => {
    const slow = createEngine({
      command: process.execPath,
      prefixArgs: [FIXTURE],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', FAKE_BOOT_MS: '60000' },
      model: 'modelo.bin',
      threads: 1,
      readyTimeoutMs: 1000,
    })
    engines.push(slow)
    await expect(slow.ensure()).rejects.toMatchObject({ code: 'engine-timeout' })
  })

  it('motor que sai logo é recusado', async () => {
    const engine = fake({}, { prefixArgs: [join(dir, 'missing.mjs')] })
    await expect(engine.ensure()).rejects.toMatchObject({ code: expect.stringMatching(/engine-/) })
  })

  it('sem o segredo, o motor não responde; e o segredo não entra no log', async () => {
    const engine = fake()
    await engine.ensure()
    const args = await argsOf()
    const port = valueOf(args, '--port')
    const secret = valueOf(args, '--request-path')!
    const outside = await fetch(`http://127.0.0.1:${port}/health`)
    expect(outside.status).toBe(404)
    expect(JSON.stringify(logged)).not.toContain(secret.slice(1))
  })

  it('stop derruba o processo e a porta fecha', async () => {
    const engine = fake()
    await engine.ensure()
    const port = valueOf(await argsOf(), '--port')
    engine.stop()
    await new Promise((done) => setTimeout(done, 300))
    await expect(fetch(`http://127.0.0.1:${port}/`)).rejects.toThrow()
  })

  it('encerra o motor órfão do PID anterior, se for mesmo um whisper-server', async () => {
    const orphan = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
    const pidFile = join(dir, 'engine.pid')
    await writeFile(pidFile, String(orphan.pid))
    const engine = createEngine({
      command: process.execPath,
      prefixArgs: [FIXTURE],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      model: 'modelo.bin',
      threads: 1,
      pidFile,
      identify: async () => true,
      readyTimeoutMs: 15_000,
    })
    engines.push(engine)
    const exited = new Promise((done) => orphan.once('exit', done))
    await engine.ensure()
    await exited
    expect(orphan.signalCode !== null || orphan.exitCode !== null).toBe(true)
  })

  it('não mexe em um PID que não é o motor', async () => {
    const unrelated = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
    const pidFile = join(dir, 'engine.pid')
    await writeFile(pidFile, String(unrelated.pid))
    const engine = fake({}, {})
    const other = createEngine({
      command: process.execPath,
      prefixArgs: [FIXTURE],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      model: 'modelo.bin',
      threads: 1,
      pidFile,
      identify: async () => false,
      readyTimeoutMs: 15_000,
    })
    engines.push(other)
    await other.ensure()
    expect(unrelated.exitCode).toBeNull()
    unrelated.kill()
    engine.stop()
  })
})
