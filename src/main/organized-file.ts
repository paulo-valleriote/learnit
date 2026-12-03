// Arquivo `_generated/Organized version.md` (spec, seções 3 e 8). Lido a cada vez como não confiável.
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { OrganizedDoc } from '../shared/organized'
import { parseOrganized } from './organize'
import { subjectPath } from './notes'

const MAX_BYTES = 1024 * 1024
const DIR = '_generated'
const FILE = 'Organized version.md'

/** Versão organizada do Assunto; `undefined` se nunca foi gerada. Nada é escrito aqui. */
export function readOrganized(root: string, subject: string): OrganizedDoc | undefined {
  const path = join(subjectPath(root, subject), DIR, FILE)
  let size: number
  try {
    size = statSync(path).size
  } catch {
    return undefined
  }
  if (size > MAX_BYTES) return { broken: true, sources: [], body: '', flags: [] }
  return parseOrganized(readFileSync(path, 'utf8'))
}

/** Gravação atômica: o arquivo anterior só sai quando o novo está no disco. */
export function writeOrganized(root: string, subject: string, content: string): void {
  const dir = join(subjectPath(root, subject), DIR)
  mkdirSync(dir, { recursive: true })
  // Não termina em `.md`: se sobrar de uma queda, a lista de Notas ignora.
  const temp = join(dir, `.${randomUUID()}.tmp`)
  try {
    writeFileSync(temp, content)
    renameSync(temp, join(dir, FILE))
  } finally {
    rmSync(temp, { force: true })
  }
}
