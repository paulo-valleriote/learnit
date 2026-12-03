// Arquivo `_generated/Organized version.md` (spec, seções 3 e 8). Lido a cada vez como não confiável.
// A saída nova é montada numa pasta temporária (`.tmp-<id>`, dentro de `_generated`); só troca a anterior quando está
// completa, e a anterior vai para a Lixeira. Sobras são apagadas na abertura do app.
import { randomUUID } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { FLAG_HEADINGS, type OrganizedDoc } from '../shared/organized'
import { OrganizeError } from './organize-call'
import { hashNote, parseOrganized } from './organize'
import { listNotes, listSubjects, readNote, subjectPath } from './notes'

const MAX_BYTES = 1024 * 1024
const DIR = '_generated'
const FILE = 'Organized version.md'
// Prefixo da pasta temporária: não é `.md` nem começa com `_`, então a lista de Notas e de Assuntos a ignora.
const STAGE = '.tmp-'
const GONE = 'The subject folder is gone (removed outside the app). Nothing was saved.'
const TRASH_KEPT = "Couldn't move the previous version to the Recycle Bin, so it was kept. The new version is ready: Try again."
const WRITE_FAILED = "Couldn't save the new version to disk. Nothing was replaced. Try again."

/** Saída completa: lê como Versão, tem a seção de Avisos e termina com quebra de linha (o que o render escreve). */
const complete = (content: string) => {
  const doc = parseOrganized(content)
  return !doc.broken && content.endsWith('\n') && FLAG_HEADINGS.some((heading) => content.includes(`## ${heading}`))
}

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

/** Notas legíveis do Assunto agora, com o hash do conteúdo como a geração o guarda. Ilegível não entra. */
export function currentSources(root: string, subject: string): { file: string; hash: string }[] {
  return listNotes(root, subject)
    .filter((note) => !note.unreadable)
    .map((note) => ({ file: note.file, hash: hashNote(readNote(root, subject, note.file)) }))
}

/** Pasta `_generated` do Assunto, sem recriar o Assunto. Link recusado. */
function generatedDir(root: string, subject: string): string {
  const dir = join(subjectPath(root, subject), DIR)
  if (!existsSync(subjectPath(root, subject))) throw new OrganizeError('failed', GONE)
  if (plainEntry(dir) === 'link') throw new OrganizeError('failed', 'Organized version folder is a link. Nothing was saved.')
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
  // Gravado e confirmado no disco: o que sobrar de uma queda é conferido na abertura.
  const handle = openSync(join(dir, name, FILE), 'wx')
  try {
    writeSync(handle, content)
    fsyncSync(handle)
  } finally {
    closeSync(handle)
  }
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
  if (!staged.startsWith(STAGE) || plainEntry(dir) !== 'plain' || plainEntry(from) !== 'plain') throw new OrganizeError('failed', GONE)
  if (plainEntry(to) === 'link') throw new OrganizeError('failed', 'Organized version is a link. Nothing was saved.')
  if (plainEntry(to) === 'plain') {
    try {
      await trash(to)
    } catch {
      throw new OrganizeError('failed', TRASH_KEPT)
    }
  }
  try {
    renameSync(join(from, FILE), to)
  } catch {
    throw new OrganizeError('failed', existsSync(subjectPath(root, subject)) ? WRITE_FAILED : GONE)
  }
  // Já trocada: a pasta temporária vazia não impede nada (a sobra some na abertura).
  try {
    rmSync(from, { recursive: true, force: true })
  } catch {}
}

/** Descarta a montagem (cancelada antes da troca): nada fica para trás. */
export function discardStaged(root: string, subject: string, staged: string): void {
  const dir = join(subjectPath(root, subject), DIR)
  if (staged.startsWith(STAGE) && plainEntry(join(dir, staged)) === 'plain') rmSync(join(dir, staged), { recursive: true, force: true })
}

/**
 * Na abertura. Sem arquivo final (queda entre a Lixeira e a troca), a saída completa mais nova vira a Versão organizada;
 * com arquivo final, as sobras são só apagadas. Sobra parcial, link ou sem arquivo nunca é promovida. Links não são seguidos.
 */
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
    const stages = readdirSync(dir).filter((name) => name.startsWith(STAGE) && plainEntry(join(dir, name)) === 'plain')
    if (plainEntry(join(dir, FILE)) === 'missing') {
      let newest: { file: string; at: number } | undefined
      for (const name of stages) {
        const file = join(dir, name, FILE)
        if (plainEntry(file) !== 'plain') continue
        const at = statSync(file).mtimeMs
        if (complete(readFileSync(file, 'utf8')) && (!newest || at > newest.at)) newest = { file, at }
      }
      if (newest) {
        try {
          renameSync(newest.file, join(dir, FILE))
        } catch {
          // Não promovida: a sobra é apagada abaixo, como antes.
        }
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
