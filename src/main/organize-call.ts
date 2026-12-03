// A chamada isolada ao `claude` para Organizar (spec, seção 7). Único lugar que fala com o Claude Code nessa geração.
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ClaudeProgram } from './claude'
import { ORGANIZE_MODEL, SCHEMA, SYSTEM_PROMPT } from './organize'

/** Teto de 5 minutos por geração (spec, seção 8). */
export const ORGANIZE_TIMEOUT_MS = 5 * 60 * 1000
const MAX_OUTPUT = 16 * 1024 * 1024
const MAX_TOKENS = '64000'

export interface Usage {
  /** Percentual já usado das janelas, quando a resposta traz (`utilization` é fração nas execuções reais). */
  fiveHour?: number
  sevenDay?: number
  /** Uso extra: cobrança à parte. */
  overage: boolean
}

// `utilization` vem como fração (0,48 = 48%). Só número finito e não negativo; o resto não aparece.
const percent = (window: unknown): number | undefined => {
  const utilization = (window as { utilization?: unknown } | undefined)?.utilization
  return typeof utilization === 'number' && Number.isFinite(utilization) && utilization >= 0 ? utilization * 100 : undefined
}

/** Procura o valor de uma chave em qualquer nível do evento (o formato do evento não é documentado). */
function find(value: unknown, key: string): unknown {
  if (value && typeof value === 'object') {
    if (!Array.isArray(value) && key in value) return (value as Record<string, unknown>)[key]
    for (const item of Object.values(value)) {
      const found = find(item, key)
      if (found !== undefined) return found
    }
  }
  return undefined
}

/** Lê a saída `stream-json`: o último `result` e o uso das janelas. Sem resultado ou com erro, lança. */
export function parseStream(stdout: string): { value: unknown; usage: Usage } {
  // Linha que não é JSON (aviso solto no stdout) é ignorada; sem resultado, a chamada falha.
  const events = stdout.split('\n').flatMap((line) => {
    try {
      return [JSON.parse(line) as Record<string, unknown>]
    } catch {
      return []
    }
  })
  const result = [...events].reverse().find((event) => event.type === 'result')
  if (!result || result.is_error || result.structured_output === undefined) {
    throw new Error('Claude Code did not return a result')
  }
  const limits = events.filter((event) => event.type === 'rate_limit_event')
  const windows = find(limits, 'unifiedWindows')
  const usage: Usage = {
    fiveHour: percent(find(windows, 'five_hour')),
    sevenDay: percent(find(windows, 'seven_day')),
    overage: find(limits, 'isUsingOverage') === true,
  }
  return { value: result.structured_output, usage }
}

/** Roda o processo com a entrada, sem shell, com prazo e teto de saída. Devolve a saída mesmo se o código for diferente de zero. */
function spawnClaude(
  cmd: { file: string; args: string[]; env: NodeJS.ProcessEnv },
  input: string,
  cwd: string,
  timeoutMs: number,
): Promise<string> {
  return new Promise((ok, fail) => {
    const child = spawn(cmd.file, cmd.args, { cwd, env: cmd.env, windowsHide: true, shell: false })
    let out = ''
    const kill = (reason: string) => {
      child.kill()
      fail(new Error(reason))
    }
    const timer = setTimeout(() => kill('Claude Code timed out'), timeoutMs)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      out += chunk
      if (out.length > MAX_OUTPUT) kill('Claude Code output too large')
    })
    child.stderr.resume()
    child.on('error', (error) => {
      clearTimeout(timer)
      fail(error)
    })
    child.on('close', () => {
      clearTimeout(timer)
      ok(out)
    })
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
}

export interface OrganizeCall {
  value: unknown
  usage: Usage
  /** Segundos desde o início da chamada. */
  seconds: number
}

/**
 * Chama o `claude` com os argumentos da seção 7: sem ferramentas, sem configurações, sem MCP, sem sessão,
 * em pasta temporária vazia. As Notas entram pela entrada padrão. A conta ativa é a da própria pessoa.
 */
export async function runOrganize({
  program,
  env,
  input,
  system = SYSTEM_PROMPT,
  timeoutMs = ORGANIZE_TIMEOUT_MS,
}: {
  program: ClaudeProgram
  env: NodeJS.ProcessEnv
  input: string
  system?: string
  timeoutMs?: number
}): Promise<OrganizeCall> {
  const file = program.locate(env)
  if (!file) throw new Error('Claude Code not found')
  const args = [
    '-p',
    '--model',
    ORGANIZE_MODEL,
    '--effort',
    'low',
    '--safe-mode',
    '--strict-mcp-config',
    '--tools',
    '',
    '--setting-sources',
    '',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--system-prompt',
    system,
    '--json-schema',
    JSON.stringify(SCHEMA),
    '--output-format',
    'stream-json',
    '--verbose',
  ]
  const cmd = program.command(file, args, { ...env, CLAUDE_CODE_MAX_OUTPUT_TOKENS: MAX_TOKENS })
  const started = Date.now()
  const cwd = await mkdtemp(join(tmpdir(), 'learnit-organize-'))
  try {
    const stdout = await spawnClaude(cmd, input, cwd, timeoutMs)
    return { ...parseStream(stdout), seconds: (Date.now() - started) / 1000 }
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
}
