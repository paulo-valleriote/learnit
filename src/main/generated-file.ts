// Saídas geradas em `_generated/` (spec, seções 3, 8 e 9): Versão organizada (um arquivo) e Slides (uma pasta).
// A saída nova é montada numa pasta temporária (`.tmp-<id>`, dentro de `_generated`); só troca a anterior quando está
// completa, e a anterior vai para a Lixeira. Sobras são apagadas na abertura do app. Links não são seguidos.
import { randomUUID } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { OrganizeError } from './organize-call'
import { listSubjects, subjectPath } from './notes'

export const GENERATED_DIR = '_generated'
// Prefixo da pasta temporária: não é `.md` nem começa com `_`, então a lista de Notas e de Assuntos a ignora.
export const STAGE = '.tmp-'
export const GONE = 'The subject folder is gone (removed outside the app). Nothing was saved.'
const TRASH_KEPT = "Couldn't move the previous version to the Recycle Bin, so it was kept. The new version is ready: Try again."
const WRITE_FAILED = "Couldn't save the new version to disk. Nothing was replaced. Try again."

/** Existe e não é link (symlink ou junction): nada fora da pasta do Assunto é lido nem escrito por ele. */
export function plainEntry(path: string): 'missing' | 'plain' | 'link' {
  try {
    const stat = lstatSync(path)
    return stat.isSymbolicLink() ? 'link' : 'plain'
  } catch {
    return 'missing'
  }
}

/** Pasta `_generated` do Assunto, sem recriar o Assunto. Link recusado. */
export function generatedDir(root: string, subject: string): string {
  const dir = join(subjectPath(root, subject), GENERATED_DIR)
  if (!existsSync(subjectPath(root, subject))) throw new OrganizeError('failed', GONE)
  if (plainEntry(dir) === 'link') throw new OrganizeError('failed', 'Generated folder is a link. Nothing was saved.')
  try {
    mkdirSync(dir)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
  return dir
}

/** Escreve um arquivo novo, gravado e confirmado no disco (o que sobrar de uma queda é conferido na abertura). */
export function writeNew(path: string, content: string): void {
  const handle = openSync(path, 'wx')
  try {
    writeSync(handle, content)
    fsyncSync(handle)
  } finally {
    closeSync(handle)
  }
}

/**
 * Monta a saída nova numa pasta temporária, sem tocar na anterior. `fill` cria a entrada `entry` (arquivo ou pasta) dentro
 * dela. Devolve o nome da pasta temporária (dentro de `_generated`). Se o Assunto sumiu, falha: nunca é recriado.
 */
export function stageGenerated(root: string, subject: string, entry: string, fill: (target: string) => void): string {
  const dir = generatedDir(root, subject)
  const name = `${STAGE}${randomUUID()}`
  mkdirSync(join(dir, name))
  try {
    fill(join(dir, name, entry))
  } catch (error) {
    rmSync(join(dir, name), { recursive: true, force: true })
    throw error
  }
  return name
}

/**
 * Troca a anterior pela montada: antes, a anterior vai para a Lixeira (`trash`). Se a Lixeira falha, a anterior e a
 * montada ficam como estão, e a pessoa pode tentar de novo sem gerar.
 */
export async function commitGenerated(
  root: string,
  subject: string,
  staged: string,
  entry: string,
  trash: (path: string) => Promise<void>,
): Promise<void> {
  const dir = join(subjectPath(root, subject), GENERATED_DIR)
  const from = join(dir, staged, entry)
  const to = join(dir, entry)
  if (!staged.startsWith(STAGE) || plainEntry(dir) !== 'plain' || plainEntry(join(dir, staged)) !== 'plain' || plainEntry(from) !== 'plain') {
    throw new OrganizeError('failed', GONE)
  }
  if (plainEntry(to) === 'link') throw new OrganizeError('failed', 'Generated output is a link. Nothing was saved.')
  if (plainEntry(to) === 'plain') {
    try {
      await trash(to)
    } catch {
      throw new OrganizeError('failed', TRASH_KEPT)
    }
  }
  try {
    renameSync(from, to)
  } catch {
    throw new OrganizeError('failed', existsSync(subjectPath(root, subject)) ? WRITE_FAILED : GONE)
  }
  // Já trocada: a pasta temporária vazia não impede nada (a sobra some na abertura).
  try {
    rmSync(join(dir, staged), { recursive: true, force: true })
  } catch {}
}

/** Descarta a montagem (cancelada antes da troca): nada fica para trás. */
export function discardStaged(root: string, subject: string, staged: string): void {
  const dir = join(subjectPath(root, subject), GENERATED_DIR)
  if (staged.startsWith(STAGE) && plainEntry(join(dir, staged)) === 'plain') rmSync(join(dir, staged), { recursive: true, force: true })
}

/** Uma saída que a abertura pode promover: `complete` diz se a montagem está inteira. */
export interface GeneratedEntry {
  name: string
  complete(path: string): boolean
}

/**
 * Na abertura. Sem a entrada final (queda entre a Lixeira e a troca), a montagem completa mais nova vira a entrada;
 * com ela, as sobras são só apagadas. Sobra parcial, link ou sem entrada completa nunca é promovida.
 */
export function sweepStaged(root: string, entries: GeneratedEntry[]): void {
  let subjects: string[] = []
  try {
    subjects = listSubjects(root)
  } catch {
    return
  }
  for (const subject of subjects) {
    const dir = join(root, subject, GENERATED_DIR)
    if (plainEntry(dir) !== 'plain') continue
    const stages = readdirSync(dir).filter((name) => name.startsWith(STAGE) && plainEntry(join(dir, name)) === 'plain')
    for (const entry of entries) {
      if (plainEntry(join(dir, entry.name)) !== 'missing') continue
      let newest: { path: string; at: number } | undefined
      for (const name of stages) {
        const path = join(dir, name, entry.name)
        if (plainEntry(path) !== 'plain' || !entry.complete(path)) continue
        const at = statSync(path).mtimeMs
        if (!newest || at > newest.at) newest = { path, at }
      }
      if (!newest) continue
      try {
        renameSync(newest.path, join(dir, entry.name))
      } catch {
        // Não promovida: a sobra é apagada abaixo.
      }
    }
    for (const name of stages) {
      try {
        rmSync(join(dir, name), { recursive: true, force: true })
      } catch {
        // Sobra presa (aberta por outro programa): a próxima abertura tenta de novo.
      }
    }
  }
}
