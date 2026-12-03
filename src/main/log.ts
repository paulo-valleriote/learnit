import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Spec, seção 11: horário, tipo de erro, versões e códigos de saída. Nada de conteúdo, títulos, caminhos ou segredos.
const FIELDS = new Set(['event', 'app', 'electron', 'chrome', 'node', 'platform', 'arch', 'code', 'reason', 'exitCode'])
// Texto curto e simples: sem espaço, barra, dois-pontos ou acento, para que frases e caminhos não entrem.
const SAFE_TEXT = /^[A-Za-z0-9._-]{1,64}$/

export type LogFields = Record<string, unknown>

/** Só os campos da lista, com valores curtos e simples; o resto é descartado sem aviso. */
export function allowed(fields: LogFields): Record<string, string | number> {
  const kept: Record<string, string | number> = {}
  for (const [key, value] of Object.entries(fields)) {
    if (!FIELDS.has(key)) continue
    if (typeof value === 'number' && Number.isFinite(value)) kept[key] = value
    else if (typeof value === 'string' && SAFE_TEXT.test(value)) kept[key] = value
  }
  return kept
}

/** Código do erro (ex.: ENOENT) ou o nome da classe; a mensagem pode trazer caminhos. */
export function errorCode(error: unknown): string | undefined {
  const { code, name } = (error ?? {}) as { code?: unknown; name?: unknown }
  if (typeof code === 'string') return code
  return typeof name === 'string' ? name : undefined
}

/** Um arquivo `learnit.log` que gira ao passar de `maxBytes`, guardando `keep` anteriores. */
export function createLog({ dir, maxBytes = 256 * 1024, keep = 2 }: { dir: string; maxBytes?: number; keep?: number }) {
  const file = join(dir, 'learnit.log')
  const archive = (index: number) => join(dir, `learnit.${index}.log`)

  const size = () => {
    try {
      return statSync(file).size
    } catch {
      return 0
    }
  }
  const rotate = () => {
    rmSync(archive(keep), { force: true })
    for (let index = keep - 1; index >= 1; index--) {
      if (existsSync(archive(index))) renameSync(archive(index), archive(index + 1))
    }
    if (existsSync(file)) renameSync(file, archive(1))
  }

  return {
    file,
    /** Nunca lança: falhar em registrar não pode derrubar o app. */
    write(event: string, fields: LogFields = {}) {
      const line = `${JSON.stringify({ at: new Date().toISOString(), ...allowed({ event, ...fields }) })}\n`
      try {
        mkdirSync(dir, { recursive: true })
        if (size() + Buffer.byteLength(line) > maxBytes) rotate()
        appendFileSync(file, line)
      } catch {
        // Sem log não há o que fazer: o app segue.
      }
    },
  }
}
