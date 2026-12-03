import { execFile } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  CLAUDE_MIN_VERSION,
  createClaudeChecker,
  detectClaude,
  findClaude,
  isOlder,
  parseLoggedIn,
  parseVersion,
  run,
  type ClaudeRunner,
} from './claude'

// Claude Code falso: o mesmo papel do whisper falso. Os testes nunca executam um claude de verdade.
const fake = resolve('src/main/fixtures/fake-claude.mjs')
const EMAIL = 'pessoa@exemplo.invalid'

let dir: string
let home: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'learnit-claude-'))
  home = join(dir, 'home')
  mkdirSync(join(home, '.local', 'bin'), { recursive: true })
})

afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** Pasta do PATH com um `claude.exe` (o conteúdo nunca é executado pela busca). */
function binDir(name: string, file = 'claude.exe'): string {
  const bin = join(dir, name)
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, file), '')
  return bin
}

/** Executa o `claude` falso no lugar do arquivo encontrado. */
function fakeRunner(mode: Record<string, string>, timeoutMs?: number): ClaudeRunner {
  return (_file, args) =>
    run(process.execPath, [fake, ...args], { ...process.env, ELECTRON_RUN_AS_NODE: '1', ...mode }, timeoutMs)
}

describe('busca do claude.exe', () => {
  it('acha no PATH e não usa claude.cmd', () => {
    const bin = binDir('path')
    writeFileSync(join(bin, 'claude.cmd'), '')
    expect(findClaude({ PATH: bin })).toBe(join(bin, 'claude.exe'))
    expect(findClaude({ PATH: binDir('cmd-only', 'claude.cmd') })).toBeUndefined()
  })

  it('acha em %USERPROFILE%\\.local\\bin quando não está no PATH', () => {
    writeFileSync(join(home, '.local', 'bin', 'claude.exe'), '')
    expect(findClaude({ PATH: '', USERPROFILE: home })).toBe(join(home, '.local', 'bin', 'claude.exe'))
  })

  it('nunca usa entrada relativa do PATH (nem o diretório atual)', () => {
    const relative = ['.', 'bin', ''].join(delimiter)
    expect(findClaude({ PATH: relative, USERPROFILE: home })).toBeUndefined()
  })

  it('aceita entrada do PATH entre aspas, como o Windows deixa', () => {
    const bin = binDir('quoted')
    expect(findClaude({ PATH: `"${bin}"` })).toBe(join(bin, 'claude.exe'))
  })

  it('prefere o PATH à pasta do usuário', () => {
    const bin = binDir('first')
    writeFileSync(join(home, '.local', 'bin', 'claude.exe'), '')
    expect(findClaude({ PATH: bin, USERPROFILE: home })).toBe(join(bin, 'claude.exe'))
  })
})

describe('versão e login', () => {
  it('lê a versão da saída e compara com o mínimo', () => {
    expect(parseVersion('2.1.335 (Claude Code)\n')).toBe('2.1.335')
    expect(parseVersion('erro estranho')).toBeUndefined()
    expect(isOlder('2.1.334', '2.1.335')).toBe(true)
    expect(isOlder('2.1.335', '2.1.335')).toBe(false)
    expect(isOlder('2.10.0', '2.9.9')).toBe(false)
    expect(CLAUDE_MIN_VERSION).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it('lê só loggedIn do JSON', () => {
    expect(parseLoggedIn(JSON.stringify({ loggedIn: true, email: EMAIL }))).toBe(true)
    expect(parseLoggedIn(JSON.stringify({ loggedIn: false }))).toBe(false)
    expect(parseLoggedIn('não é json')).toBeUndefined()
    expect(parseLoggedIn(JSON.stringify({ email: EMAIL }))).toBeUndefined()
  })
})

describe('detectClaude', () => {
  const found = () => binDir('ok')

  it('sem Claude Code: missing, com o comando de instalação', async () => {
    const state = await detectClaude({ env: { PATH: '', USERPROFILE: home }, run: fakeRunner({}) })
    expect(state).toEqual({ status: 'missing', minimum: CLAUDE_MIN_VERSION, command: expect.stringContaining('install.ps1') })
  })

  it('instalado, versão nova e logado: ready, sem campos pessoais', async () => {
    const state = await detectClaude({
      env: { PATH: found(), USERPROFILE: home },
      run: fakeRunner({ FAKE_CLAUDE_VERSION: CLAUDE_MIN_VERSION, FAKE_CLAUDE_AUTH: 'yes' }),
    })
    expect(state).toEqual({ status: 'ready', version: CLAUDE_MIN_VERSION, minimum: CLAUDE_MIN_VERSION })
    expect(JSON.stringify(state)).not.toContain(EMAIL)
  })

  it('versão antiga: outdated, sem checar o login', async () => {
    const state = await detectClaude({
      env: { PATH: found(), USERPROFILE: home },
      run: fakeRunner({ FAKE_CLAUDE_VERSION: '2.0.0', FAKE_CLAUDE_AUTH: 'yes' }),
    })
    expect(state).toMatchObject({ status: 'outdated', version: '2.0.0', command: 'claude update' })
  })

  it('sem login: logged-out, com o comando de login', async () => {
    const state = await detectClaude({
      env: { PATH: found(), USERPROFILE: home },
      run: fakeRunner({ FAKE_CLAUDE_VERSION: CLAUDE_MIN_VERSION, FAKE_CLAUDE_AUTH: 'no' }),
    })
    expect(state).toMatchObject({ status: 'logged-out', command: 'claude auth login' })
  })

  it('processo que deixa a saída aberta: o prazo do app vale e vira broken', async () => {
    const started = Date.now()
    const state = await detectClaude({
      env: { PATH: found(), USERPROFILE: home },
      run: fakeRunner({ FAKE_CLAUDE_VERSION: 'hang' }, 300),
    })
    expect(state.status).toBe('broken')
    expect(Date.now() - started).toBeLessThan(2500)
  })

  it('saída inesperada ou falha ao rodar: broken', async () => {
    const env = { PATH: found(), USERPROFILE: home }
    const garbage = await detectClaude({ env, run: fakeRunner({ FAKE_CLAUDE_VERSION: CLAUDE_MIN_VERSION, FAKE_CLAUDE_AUTH: 'garbage' }) })
    expect(garbage.status).toBe('broken')
    const crash = await detectClaude({ env, run: fakeRunner({ FAKE_CLAUDE_VERSION: 'crash' }) })
    expect(crash.status).toBe('broken')
  })
})

describe('createClaudeChecker', () => {
  it('check antigo que termina depois do novo não sobrescreve o estado', async () => {
    const bin = binDir('race')
    let release!: () => void
    const slow = new Promise<void>((ok) => (release = ok))
    let versions = 0
    const runner: ClaudeRunner = async (_file, args) => {
      if (args[0] === 'auth') return JSON.stringify({ loggedIn: true })
      if (versions++ === 0) {
        await slow
        return '2.0.0 (Claude Code)'
      }
      return `${CLAUDE_MIN_VERSION} (Claude Code)`
    }
    const emitted: string[] = []
    const checker = createClaudeChecker({ env: { PATH: bin }, run: runner, emit: (state) => emitted.push(state.status) })
    const stale = checker.check()
    await checker.check()
    release()
    await stale
    expect(await checker.get()).toMatchObject({ status: 'ready' })
    expect(emitted).toEqual(['ready'])
  })
})
