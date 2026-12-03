// Arquivo `_generated/Organized version.md` (spec, seções 3 e 8). Lido a cada vez como não confiável.
// A saída nova é montada numa pasta temporária (`.tmp-<id>`, dentro de `_generated`); só troca a anterior quando está
// completa, e a anterior vai para a Lixeira. Sobras são apagadas na abertura do app.
import { randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { OrganizedDoc } from '../shared/organized'
import { OrganizeError } from './organize-call'
import { parseOrganized } from './organize'
import { listSubjects, subjectPath } from './notes'

const MAX_BYTES = 1024 * 1024
const DIR = '_generated'
const FILE = 'Organized version.md'
// Prefixo da pasta temporária: não é `.md` nem começa com `_`, então a lista de Notas e de Assuntos a ignora.
const STAGE = '.tmp-'

/** Existe e não é link (symlink ou junction): nada fora da pasta do Assunto é lido nem escrito por ele. */
function plainEntry(path: string): 'missing' | 'plain' | 'link' {
  try {
    const stat = lstatSync(path)
    return stat.isSymbolicLink() ? 'link' : 'plain'
  } catch {
    return 'missing'
  }
}

const broken = (): OrganizedDoc => ({ broken: true, sources: [], body: '', flags: [] })

/** Versão organizada do Assunto; `undefined` se nunca foi gerada. Nada é escrito aqui. */
export function readOrganized(root: string, subject: string): OrganizedDoc | undefined {
  const dir = join(subjectPath(root, subject), DIR)
  if (plainEntry(dir) === 'link') return broken()
  const path = join(dir, FILE)
  const state = plainEntry(path)
  if (state === 'missing') return undefined
  if (state === 'link') return broken()
  if (lstatSync(path).size > MAX_BYTES) return broken()
  return parseOrganized(readFileSync(path, 'utf8'))
}

/** Pasta `_generated` do Assunto, sem recriar o Assunto. Link recusado. */
function generatedDir(root: string, subject: string): string {
  const dir = join(subjectPath(root, subject), DIR)
  if (plainEntry(dir) === 'link') throw new Error('Organized version folder is a link')
  try {
    mkdirSync(dir)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
  return dir
}

/**
 * Monta a saída nova numa pasta temporária, sem tocar na anterior. Devolve o nome da pasta (dentro de `_generated`).
 * Se o Assunto sumiu, falha: nunca é recriado.
 */
export function stageOrganized(root: string, subject: string, content: string): string {
  const dir = generatedDir(root, subject)
  const name = `${STAGE}${randomUUID()}`
  mkdirSync(join(dir, name))
  writeFileSync(join(dir, name, FILE), content, { flag: 'wx' })
  return name
}

/**
 * Troca a anterior pela montada: antes, a anterior vai para a Lixeira (`trash`). Se a Lixeira falha, a anterior e a
 * montada ficam como estão, e a pessoa pode tentar de novo sem gerar.
 */
export async function commitOrganized(root: string, subject: string, staged: string, trash: (path: string) => Promise<void>): Promise<void> {
  const dir = join(subjectPath(root, subject), DIR)
  const from = join(dir, staged)
  const to = join(dir, FILE)
  if (!staged.startsWith(STAGE) || plainEntry(dir) !== 'plain' || plainEntry(from) !== 'plain') {
    throw new OrganizeError('failed', 'The subject was removed while organizing. Nothing was saved.')
  }
  if (plainEntry(to) === 'link') throw new Error('Organized version is a link')
  if (plainEntry(to) === 'plain') {
    try {
      await trash(to)
    } catch {
      throw new OrganizeError('failed', "Couldn't move the previous version to the Recycle Bin, so it was kept. The new version is ready: Try again.")
    }
  }
  renameSync(join(from, FILE), to)
  rmSync(from, { recursive: true, force: true })
}

/** Apaga as pastas temporárias de todos os Assuntos (sobras de uma queda ou de uma troca não feita). Links não são seguidos. */
export function sweepStaged(root: string): void {
  let subjects: string[] = []
  try {
    subjects = listSubjects(root)
  } catch {
    return
  }
  for (const subject of subjects) {
    const dir = join(root, subject, DIR)
    if (plainEntry(dir) !== 'plain') continue
    for (const name of readdirSync(dir)) {
      if (!name.startsWith(STAGE) || plainEntry(join(dir, name)) !== 'plain') continue
      try {
        rmSync(join(dir, name), { recursive: true, force: true })
      } catch {
        // Sobra presa (aberta por outro programa): a próxima abertura tenta de novo.
      }
    }
  }
}
