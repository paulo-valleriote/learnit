// Arquivo `_generated/Organized version.md` (spec, seções 3 e 8). Lido a cada vez como não confiável.
import { randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { OrganizedDoc } from '../shared/organized'
import { parseOrganized } from './organize'
import { subjectPath } from './notes'

const MAX_BYTES = 1024 * 1024
const DIR = '_generated'
const FILE = 'Organized version.md'

/** Existe e não é link (symlink ou junction): nada fora da pasta do Assunto é lido nem escrito por ele. */
function plainEntry(path: string): 'missing' | 'plain' | 'link' {
  try {
    const stat = lstatSync(path)
    return stat.isSymbolicLink() ? 'link' : 'plain'
  } catch {
    return 'missing'
  }
}

/** Versão organizada do Assunto; `undefined` se nunca foi gerada. Nada é escrito aqui. */
export function readOrganized(root: string, subject: string): OrganizedDoc | undefined {
  const dir = join(subjectPath(root, subject), DIR)
  if (plainEntry(dir) === 'link') return { broken: true, sources: [], body: '', flags: [] }
  const path = join(dir, FILE)
  const state = plainEntry(path)
  if (state === 'missing') return undefined
  if (state === 'link') return { broken: true, sources: [], body: '', flags: [] }
  if (lstatSync(path).size > MAX_BYTES) return { broken: true, sources: [], body: '', flags: [] }
  return parseOrganized(readFileSync(path, 'utf8'))
}

/**
 * Gravação atômica: o arquivo anterior só sai quando o novo está no disco. Não cria a pasta do Assunto:
 * se ela sumiu (excluída ou renomeada durante a geração), a gravação falha.
 */
export function writeOrganized(root: string, subject: string, content: string): void {
  const subjectDir = subjectPath(root, subject)
  const dir = join(subjectDir, DIR)
  if (plainEntry(dir) === 'link' || plainEntry(join(dir, FILE)) === 'link') throw new Error('Organized version folder is a link')
  // Sem `recursive`: a pasta do Assunto nunca é recriada aqui.
  try {
    mkdirSync(dir)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
  // Não termina em `.md`: se sobrar de uma queda, a lista de Notas ignora.
  const temp = join(dir, `.${randomUUID()}.tmp`)
  try {
    writeFileSync(temp, content)
    renameSync(temp, join(dir, FILE))
  } finally {
    rmSync(temp, { force: true })
  }
}
