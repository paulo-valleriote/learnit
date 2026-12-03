// A chamada isolada ao `claude` para Organizar (spec, seção 7). Único lugar que fala com o Claude Code nessa geração.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ClaudeProgram } from './claude'
import { ORGANIZE_MODEL, SCHEMA, SYSTEM_PROMPT } from './organize'

const MAX_OUTPUT = 16 * 1024 * 1024
const MAX_TOKENS = '64000'

/**
 * Falha de uma geração. `kind`: `limit` (uso esgotado, com `resetsAt` em segundos Unix), `broken` (resposta sem saída
 * estruturada: repetível), `failed` (sem resultado, rede ou sobrecarga) e `stopped` (cancelada, sem prazo, Assunto excluído).
 * `message` já é a frase para a pessoa.
 */
export class OrganizeError extends Error {
  constructor(
    readonly kind: 'limit' | 'broken' | 'failed' | 'stopped' | 'refused',
    message: string,
    readonly resetsAt?: number,
  ) {
    super(message)
    this.name = 'OrganizeError'
  }
}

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

/** Lê a saída `stream-json`: o último `result` e o uso das janelas. Falha com `OrganizeError`. */
export function parseStream(stdout: string): { value: unknown; usage: Usage } {
  // Linha que não é JSON (aviso solto no stdout) é ignorada; sem resultado, a chamada falha.
  const events = stdout.split('\n').flatMap((line) => {
    try {
      return [JSON.parse(line) as Record<string, unknown>]
    } catch {
      return []
    }
  })
  const limits = events.filter((event) => event.type === 'rate_limit_event')
  // Limite esgotado: não é repetido; a pessoa vê quando renova.
  if (find(limits, 'status') === 'rejected') {
    const resetsAt = find(limits, 'resetsAt')
    const when = typeof resetsAt === 'number' ? ` It renews at ${new Date(resetsAt * 1000).toLocaleString('en-US')}.` : ''
    throw new OrganizeError('limit', `Claude Code's usage limit is reached.${when} Nothing was saved.`, typeof resetsAt === 'number' ? resetsAt : undefined)
  }
  const result = [...events].reverse().find((event) => event.type === 'result')
  if (!result || result.is_error) throw new OrganizeError('failed', 'Claude Code did not return a result. Nothing was saved. Organize again.')
  if (result.structured_output === undefined) throw new OrganizeError('broken', 'Claude Code returned no structured result.')
  const windows = find(limits, 'unifiedWindows')
  const usage: Usage = {
    fiveHour: percent(find(windows, 'five_hour')),
    sevenDay: percent(find(windows, 'seven_day')),
    overage: find(limits, 'isUsingOverage') === true,
  }
  return { value: result.structured_output, usage }
}

/**
 * Mata o `claude` e o que ele começou. Windows: a árvore inteira (`taskkill /T`), por caminho absoluto. Outros: o grupo
 * do processo (o filho foi criado como líder do grupo). Síncrono: o app pode estar fechando.
 */
export function killTree(child: ChildProcess): void {
  if (child.pid === undefined) return
  if (process.platform === 'win32') {
    const taskkill = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe')
    spawnSync(taskkill, ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true })
    return
  }
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {
    child.kill('SIGKILL')
  }
}

/**
 * Roda o processo com a entrada, sem shell. Parar (`signal`) mata a árvore e rejeita na hora, sem esperar a saída
 * fechar. O motivo da parada é o `signal.reason` (um `OrganizeError`).
 */
function spawnClaude(cmd: { file: string; args: string[]; env: NodeJS.ProcessEnv }, input: string, cwd: string, signal: AbortSignal): Promise<string> {
  return new Promise((ok, fail) => {
    if (signal.aborted) return fail(signal.reason)
    const child = spawn(cmd.file, cmd.args, {
      cwd,
      env: cmd.env,
      windowsHide: true,
      shell: false,
      detached: process.platform !== 'win32',
    })
    let out = ''
    const stop = (error: unknown) => {
      signal.removeEventListener('abort', onAbort)
      killTree(child)
      fail(error)
    }
    const onAbort = () => stop(signal.reason)
    signal.addEventListener('abort', onAbort, { once: true })
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      out += chunk
      if (out.length > MAX_OUTPUT) stop(new OrganizeError('failed', 'Claude Code returned too much text. Nothing was saved.'))
    })
    child.stderr.resume()
    child.on('error', (error) => stop(error))
    child.on('close', () => {
      signal.removeEventListener('abort', onAbort)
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
 * Chama o `claude` com os argumentos da seção 7 (Organizar é o padrão; Slides passa o seu prompt, schema e modelo): sem ferramentas, sem configurações, sem MCP, sem sessão,
 * em pasta temporária vazia. As Notas entram pela entrada padrão. A conta ativa é a da própria pessoa.
 * O prazo e o cancelamento vêm de fora, pelo `signal` (organize-job.ts).
 */
export async function runGeneration({
  program,
  env,
  input,
  system = SYSTEM_PROMPT,
  schema = SCHEMA,
  model = ORGANIZE_MODEL,
  signal,
}: {
  program: ClaudeProgram
  env: NodeJS.ProcessEnv
  input: string
  system?: string
  schema?: object
  model?: string
  signal: AbortSignal
}): Promise<OrganizeCall> {
  const file = program.locate(env)
  if (!file) throw new OrganizeError('failed', 'Claude Code not found.')
  const args = [
    '-p',
    '--model',
    model,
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
    JSON.stringify(schema),
    '--output-format',
    'stream-json',
    '--verbose',
  ]
  const cmd = program.command(file, args, { ...env, CLAUDE_CODE_MAX_OUTPUT_TOKENS: MAX_TOKENS })
  const started = Date.now()
  const cwd = await mkdtemp(join(tmpdir(), 'learnit-organize-'))
  try {
    const stdout = await spawnClaude(cmd, input, cwd, signal)
    return { ...parseStream(stdout), seconds: (Date.now() - started) / 1000 }
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
}

