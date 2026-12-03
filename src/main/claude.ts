import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, isAbsolute, join } from 'node:path'
import type { ClaudeState } from '../shared/api'

// Versão mínima do Claude Code. PROVISÓRIA: vale a usada para validar a fatia 4 no Windows (#40); trocar só aqui.
export const CLAUDE_MIN_VERSION = '2.1.335'

// Comandos que a pessoa copia. A instalação é a do Windows (code.claude.com, "Install on native Windows").
export const INSTALL_COMMAND = 'irm https://claude.ai/install.ps1 | iex'
export const UPDATE_COMMAND = 'claude update'
export const LOGIN_COMMAND = 'claude auth login'

const TIMEOUT_MS = 10_000
const MAX_OUTPUT = 64 * 1024

/**
 * Procura `claude.exe` no PATH e em `%USERPROFILE%\.local\bin`. Entradas relativas do PATH (incluindo a pasta
 * atual) são ignoradas: nunca se executa um programa vindo do diretório de trabalho. `claude.cmd` não é aceito.
 */
export function findClaude(env: NodeJS.ProcessEnv, exists: (path: string) => boolean = existsSync): string | undefined {
  // Windows aceita entradas do PATH entre aspas; sem elas, a pasta seria tratada como relativa.
  const dirs = (env.PATH ?? '')
    .split(delimiter)
    .map((dir) => dir.trim().replace(/^"(.*)"$/, '$1'))
    .filter((dir) => dir && isAbsolute(dir))
  const home = env.USERPROFILE && isAbsolute(env.USERPROFILE) ? [join(env.USERPROFILE, '.local', 'bin')] : []
  return [...dirs, ...home].map((dir) => join(dir, 'claude.exe')).find((path) => exists(path))
}

/**
 * Roda um executável sem shell, com saída limitada. Código de saída diferente de zero ainda devolve a saída.
 * O prazo é do próprio app: um processo neto que herda a saída pode manter o pipe aberto depois que o claude sai.
 */
export function run(file: string, args: string[], env: NodeJS.ProcessEnv = process.env, timeoutMs = TIMEOUT_MS): Promise<string> {
  return new Promise((ok, fail) => {
    let timer: NodeJS.Timeout | undefined
    const child = execFile(file, args, { env, maxBuffer: MAX_OUTPUT, windowsHide: true, shell: false }, (error, stdout) => {
      clearTimeout(timer)
      if (error && typeof error.code !== 'number') return fail(error)
      ok(String(stdout))
    })
    timer = setTimeout(() => {
      child.stdout?.destroy()
      child.stderr?.destroy()
      child.kill()
      fail(new Error('claude timed out'))
    }, timeoutMs)
  })
}

export type ClaudeRunner = (file: string, args: string[], env: NodeJS.ProcessEnv) => Promise<string>

/**
 * Como achar e chamar o `claude`. No instalador é o `claude.exe` real; no build de teste, o falso (claude-command.ts).
 */
export interface ClaudeProgram {
  locate(env: NodeJS.ProcessEnv, exists?: (path: string) => boolean): string | undefined
  command(file: string, args: string[], env: NodeJS.ProcessEnv): { file: string; args: string[]; env: NodeJS.ProcessEnv }
}

export const REAL_PROGRAM: ClaudeProgram = {
  locate: (env, exists) => findClaude(env, exists),
  command: (file, args, env) => ({ file, args, env }),
}

/** `claude --version` diz "2.1.335 (Claude Code)". */
export function parseVersion(text: string): string | undefined {
  return /^(\d+\.\d+\.\d+)\b/.exec(text.trim())?.[1]
}

export function isOlder(version: string, minimum: string): boolean {
  const a = version.split('.').map(Number)
  const b = minimum.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return (a[i] ?? 0) < (b[i] ?? 0)
  return false
}

/** Só `loggedIn` é lido de `claude auth status`; e-mail, organização e o resto não saem daqui. */
export function parseLoggedIn(text: string): boolean | undefined {
  try {
    const value = (JSON.parse(text) as { loggedIn?: unknown } | null)?.loggedIn
    return typeof value === 'boolean' ? value : undefined
  } catch {
    return undefined
  }
}

export async function detectClaude({
  env,
  run: runClaude,
  exists,
  program = REAL_PROGRAM,
}: {
  env: NodeJS.ProcessEnv
  run: ClaudeRunner
  exists?: (path: string) => boolean
  program?: ClaudeProgram
}): Promise<ClaudeState> {
  const minimum = CLAUDE_MIN_VERSION
  const file = program.locate(env, exists)
  if (!file) return { status: 'missing', minimum, command: INSTALL_COMMAND }
  const call = (args: string[]) => {
    const cmd = program.command(file, args, env)
    return runClaude(cmd.file, cmd.args, cmd.env)
  }

  let version: string | undefined
  try {
    version = parseVersion(await call(['--version']))
  } catch {
    version = undefined
  }
  if (!version) return { status: 'broken', minimum }
  if (isOlder(version, minimum)) return { status: 'outdated', version, minimum, command: UPDATE_COMMAND }

  let loggedIn: boolean | undefined
  try {
    loggedIn = parseLoggedIn(await call(['auth', 'status']))
  } catch {
    loggedIn = undefined
  }
  if (loggedIn === undefined) return { status: 'broken', version, minimum }
  if (!loggedIn) return { status: 'logged-out', version, minimum, command: LOGIN_COMMAND }
  return { status: 'ready', version, minimum }
}

/**
 * Estado guardado na memória: a primeira leitura roda a busca (sem travar o início, que não espera por ela);
 * "Check again" refaz. Só o status vai para o log.
 */
export function createClaudeChecker({
  env,
  run: runClaude = run,
  program,
  log = () => {},
  emit = () => {},
}: {
  env: NodeJS.ProcessEnv
  run?: ClaudeRunner
  program?: ClaudeProgram
  log?: (event: string, fields: Record<string, unknown>) => void
  /** Avisa todas as telas quando o estado muda. */
  emit?: (state: ClaudeState) => void
}) {
  let seq = 0
  let applied: ClaudeState | undefined
  let latest: Promise<ClaudeState> | undefined
  const check = () => {
    const ticket = ++seq
    latest = detectClaude({ env, run: runClaude, program }).then((state) => {
      // Um check antigo que termina depois do mais novo não sobrescreve nada.
      if (ticket === seq) {
        applied = state
        log('claude-check', { status: state.status })
        emit(state)
      }
      return applied ?? state
    })
    return latest
  }
  return { get: () => (applied ? Promise.resolve(applied) : (latest ?? check())), check }
}
