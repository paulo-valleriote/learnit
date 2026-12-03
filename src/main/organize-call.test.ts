import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { REAL_PROGRAM, type ClaudeProgram } from './claude'
import { ORGANIZE_MODEL } from './organize'
import { OrganizeError, parseStream, runGeneration } from './organize-call'

// Claude Code falso: o único `claude` que estes testes executam.
const fake = resolve('src/main/fixtures/fake-claude.mjs')
const fakeProgram: ClaudeProgram = {
  locate: () => fake,
  command: (_file, args, env) => ({ file: process.execPath, args: [fake, ...args], env: { ...env, ELECTRON_RUN_AS_NODE: '1' } }),
}

let dir: string
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'learnit-call-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

// Espera uma condição (polling curto): o neto aparece e some de forma assíncrona.
async function waitFor<T>(check: () => T | undefined, timeoutMs = 5_000): Promise<T> {
  const until = Date.now() + timeoutMs
  for (;;) {
    const value = check()
    if (value !== undefined) return value
    if (Date.now() > until) throw new Error('timed out waiting')
    await new Promise((done) => setTimeout(done, 50))
  }
}
const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

const stream = (lines: unknown[]) => lines.map((line) => JSON.stringify(line)).join('\n')

describe('parseStream', () => {
  it('pega o resultado estruturado, o uso das janelas (fração x 100) e o uso extra', () => {
    const out = parseStream(
      stream([
        { type: 'system', subtype: 'init' },
        {
          type: 'rate_limit_event',
          rate_limit_info: { isUsingOverage: false, unifiedWindows: { five_hour: { utilization: 0.12 }, seven_day: { utilization: 0.03 } } },
        },
        { type: 'result', is_error: false, structured_output: { idioma: 'pt-BR' } },
      ]),
    )
    expect(out).toEqual({ value: { idioma: 'pt-BR' }, usage: { fiveHour: 12, sevenDay: 3, overage: false } })
  })

  it('fração vira percentual sem heurística; o que não é número finito >= 0 some', () => {
    const windows = (five: unknown, seven: unknown) =>
      parseStream(
        stream([
          { type: 'rate_limit_event', rate_limit_info: { unifiedWindows: { five_hour: { utilization: five }, seven_day: { utilization: seven } } } },
          { type: 'result', is_error: false, structured_output: {} },
        ]),
      ).usage
    expect(windows(1, 0.01)).toMatchObject({ fiveHour: 100, sevenDay: 1 })
    expect(windows(-0.5, '0.3')).toMatchObject({ fiveHour: undefined, sevenDay: undefined })
    expect(windows(NaN, 0.48).sevenDay).toBeCloseTo(48)
  })

  it('linha que não é JSON não derruba a chamada', () => {
    const out = parseStream('aviso solto\n' + stream([{ type: 'result', is_error: false, structured_output: { a: 1 } }]))
    expect(out.value).toEqual({ a: 1 })
  })

  it('marca uso extra quando a resposta indica', () => {
    const out = parseStream(
      stream([
        { type: 'rate_limit_event', rate_limit_info: { isUsingOverage: true } },
        { type: 'result', is_error: false, structured_output: {} },
      ]),
    )
    expect(out.usage.overage).toBe(true)
  })

  it('recusa resposta com erro, sem resultado ou fora de JSON', () => {
    expect(() => parseStream(stream([{ type: 'result', is_error: true, result: 'x' }]))).toThrow(OrganizeError)
    expect(() => parseStream(stream([{ type: 'system' }]))).toThrow(OrganizeError)
    expect(() => parseStream('isto não é json\n')).toThrow(OrganizeError)
  })

  it('resposta sem saída estruturada é quebrada (repetível); erro comum não é', () => {
    expect(() => parseStream(stream([{ type: 'result', is_error: false, result: 'texto' }]))).toThrowError(
      expect.objectContaining({ kind: 'broken' }),
    )
    expect(() => parseStream(stream([{ type: 'result', is_error: true }]))).toThrowError(expect.objectContaining({ kind: 'failed' }))
  })

  it('limite de uso esgotado: diz quando renova, sem ser tratado como falha comum', () => {
    const at = Math.floor(Date.UTC(2026, 11, 3, 18, 0) / 1000)
    const error = (() => {
      try {
        parseStream(
          stream([
            { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: at } },
            { type: 'result', is_error: true, result: 'limit' },
          ]),
        )
      } catch (caught) {
        return caught as OrganizeError
      }
    })()
    expect(error).toBeInstanceOf(OrganizeError)
    expect(error?.kind).toBe('limit')
    expect(error?.resetsAt).toBe(at)
  })
})

describe('runGeneration', () => {
  it('chama o claude com o isolamento da seção 7 e manda as Notas pela entrada padrão', async () => {
    const argsFile = join(dir, 'args.json')
    const inputFile = join(dir, 'input.txt')
    const output = join(dir, 'out.json')
    writeFileSync(output, JSON.stringify({ idioma: 'pt-BR', secoes: [{ titulo: 'T', markdown: 'm', fontes: [1] }], avisos: [] }))
    const call = await runGeneration({
      program: fakeProgram,
      env: {
        ...process.env,
        FAKE_CLAUDE_OUTPUT: output,
        FAKE_CLAUDE_ARGS_FILE: argsFile,
        FAKE_CLAUDE_INPUT_FILE: inputFile,
        FAKE_CLAUDE_OVERAGE: 'yes',
      },
      input: 'Assunto: Saga\n\n<nota numero="1">Texto</nota>',
      signal: new AbortController().signal,
    })

    const args = JSON.parse(readFileSync(argsFile, 'utf8')) as string[]
    const flag = (name: string) => args[args.indexOf(name) + 1]
    expect(args).toContain('-p')
    expect(flag('--model')).toBe(ORGANIZE_MODEL)
    expect(flag('--effort')).toBe('low')
    expect(flag('--tools')).toBe('')
    expect(flag('--setting-sources')).toBe('')
    expect(args).toEqual(expect.arrayContaining(['--safe-mode', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence']))
    expect(args).toContain('--json-schema')
    expect(readFileSync(inputFile, 'utf8')).toBe('Assunto: Saga\n\n<nota numero="1">Texto</nota>')
    expect(call.value).toEqual({ idioma: 'pt-BR', secoes: [{ titulo: 'T', markdown: 'm', fontes: [1] }], avisos: [] })
    expect(call.usage.overage).toBe(true)
    expect(call.usage.sevenDay).toBe(3)
  })

  it('falha quando o claude não devolve resultado', async () => {
    await expect(
      runGeneration({ program: fakeProgram, env: { ...process.env, FAKE_CLAUDE_OUTPUT: '' }, input: 'x', signal: new AbortController().signal }),
    ).rejects.toThrow(OrganizeError)
  })

  it('parar a geração mata o claude e o neto dele, sem esperar a saída fechar', async () => {
    const pidFile = join(dir, 'pid.txt')
    const controller = new AbortController()
    const running = runGeneration({
      program: fakeProgram,
      env: { ...process.env, FAKE_CLAUDE_HANG: pidFile },
      input: 'x',
      signal: controller.signal,
    })
    const grandchild = await waitFor(() => (existsSync(pidFile) ? Number(readFileSync(pidFile, 'utf8')) : undefined))
    const started = Date.now()
    controller.abort(new OrganizeError('stopped', 'Cancelled. Nothing was saved.'))
    await expect(running).rejects.toMatchObject({ kind: 'stopped', message: 'Cancelled. Nothing was saved.' })
    expect(Date.now() - started).toBeLessThan(5_000)
    expect(await waitFor(() => (alive(grandchild) ? undefined : true), 10_000)).toBe(true)
  })

  it('já parado antes de começar, nada roda', async () => {
    const controller = new AbortController()
    controller.abort(new OrganizeError('stopped', 'x'))
    await expect(runGeneration({ program: fakeProgram, env: process.env, input: 'x', signal: controller.signal })).rejects.toMatchObject({
      kind: 'stopped',
    })
  })

  it('o limite de uso chega até quem chamou', async () => {
    const at = Math.floor(Date.now() / 1000) + 3600
    await expect(
      runGeneration({
        program: fakeProgram,
        env: { ...process.env, FAKE_CLAUDE_LIMIT: String(at) },
        input: 'x',
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ kind: 'limit', resetsAt: at })
  })

  it('o programa real é o próprio arquivo encontrado', () => {
    expect(REAL_PROGRAM.command('C:\\x\\claude.exe', ['-p'], {})).toEqual({ file: 'C:\\x\\claude.exe', args: ['-p'], env: {} })
  })
})
