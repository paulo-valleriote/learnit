import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { REAL_PROGRAM, type ClaudeProgram } from './claude'
import { ORGANIZE_MODEL } from './organize'
import { parseStream, runOrganize } from './organize-call'

// Claude Code falso: o único `claude` que estes testes executam.
const fake = resolve('src/main/fixtures/fake-claude.mjs')
const fakeProgram: ClaudeProgram = {
  locate: () => fake,
  command: (_file, args, env) => ({ file: process.execPath, args: [fake, ...args], env: { ...env, ELECTRON_RUN_AS_NODE: '1' } }),
}

let dir: string
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'learnit-call-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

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
    expect(() => parseStream(stream([{ type: 'result', is_error: true, result: 'x' }]))).toThrow()
    expect(() => parseStream(stream([{ type: 'system' }]))).toThrow()
    expect(() => parseStream('isto não é json\n')).toThrow()
  })
})

describe('runOrganize', () => {
  it('chama o claude com o isolamento da seção 7 e manda as Notas pela entrada padrão', async () => {
    const argsFile = join(dir, 'args.json')
    const inputFile = join(dir, 'input.txt')
    const output = join(dir, 'out.json')
    writeFileSync(output, JSON.stringify({ idioma: 'pt-BR', secoes: [{ titulo: 'T', markdown: 'm', fontes: [1] }], avisos: [] }))
    const call = await runOrganize({
      program: fakeProgram,
      env: {
        ...process.env,
        FAKE_CLAUDE_OUTPUT: output,
        FAKE_CLAUDE_ARGS_FILE: argsFile,
        FAKE_CLAUDE_INPUT_FILE: inputFile,
        FAKE_CLAUDE_OVERAGE: 'yes',
      },
      input: 'Assunto: Saga\n\n<nota numero="1">Texto</nota>',
      timeoutMs: 20_000,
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
      runOrganize({ program: fakeProgram, env: { ...process.env, FAKE_CLAUDE_OUTPUT: '' }, input: 'x', timeoutMs: 20_000 }),
    ).rejects.toThrow()
  })

  it('o programa real é o próprio arquivo encontrado', () => {
    expect(REAL_PROGRAM.command('C:\\x\\claude.exe', ['-p'], {})).toEqual({ file: 'C:\\x\\claude.exe', args: ['-p'], env: {} })
  })
})
