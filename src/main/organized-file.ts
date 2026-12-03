// Arquivo `_generated/Organized version.md` (spec, seções 3 e 8). Lido a cada vez como não confiável. A montagem e a
// troca são as de generated-file.ts; aqui ficam só o nome, a leitura e o que é uma saída completa.
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FLAG_HEADINGS, type OrganizedDoc } from '../shared/organized'
import { parseOrganized } from './organize'
import { type GeneratedEntry, GENERATED_DIR, commitGenerated, plainEntry, stageGenerated, writeNew } from './generated-file'
import { subjectPath } from './notes'

const MAX_BYTES = 1024 * 1024
export const ORGANIZED_FILE = 'Organized version.md'

/** Saída completa: lê como Versão, tem a seção de Avisos e termina com quebra de linha (o que o render escreve). */
const complete = (content: string) => {
  const doc = parseOrganized(content)
  return !doc.broken && content.endsWith('\n') && FLAG_HEADINGS.some((heading) => content.includes(`## ${heading}`))
}

export const ORGANIZED_ENTRY: GeneratedEntry = {
  name: ORGANIZED_FILE,
  complete: (path) => lstatSync(path).size <= MAX_BYTES && complete(readFileSync(path, 'utf8')),
}

const broken = (): OrganizedDoc => ({ broken: true, sources: [], body: '', flags: [] })

/** Versão organizada do Assunto; `undefined` se nunca foi gerada. Nada é escrito aqui. */
export function readOrganized(root: string, subject: string): OrganizedDoc | undefined {
  const dir = join(subjectPath(root, subject), GENERATED_DIR)
  if (plainEntry(dir) === 'link') return broken()
  const path = join(dir, ORGANIZED_FILE)
  const state = plainEntry(path)
  if (state === 'missing') return undefined
  if (state === 'link') return broken()
  if (lstatSync(path).size > MAX_BYTES) return broken()
  return parseOrganized(readFileSync(path, 'utf8'))
}

/** Monta a Versão nova (arquivo único) numa pasta temporária. */
export function stageOrganized(root: string, subject: string, content: string): string {
  return stageGenerated(root, subject, ORGANIZED_FILE, (target) => writeNew(target, content))
}

/** Troca a Versão anterior pela montada (a anterior vai para a Lixeira antes). */
export function commitOrganized(root: string, subject: string, staged: string, trash: (path: string) => Promise<void>): Promise<void> {
  return commitGenerated(root, subject, staged, ORGANIZED_FILE, trash)
}
