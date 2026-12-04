// Spec, seção 3: os arquivos são a única fonte da verdade. Tudo síncrono: uma operação por vez, sem corrida.
import { randomUUID } from 'node:crypto'
import {
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import type { NoteInfo, SaveOutcome } from '../shared/api'
import { preview } from '../shared/preview'

const MAX_BYTES = 1024 * 1024
const MAX_NAME = 120
const RESERVED = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?=[ .]*(\.|$))/i
const FRONTMATTER = /^﻿?---\r?\n((?:.*\r?\n)*?)---[ \t]*(?:\r?\n(?:\r?\n)?|$)/
// Linha de um bloco YAML simples; qualquer outra coisa é texto, e o arquivo abre inteiro.
const YAML_LINE = /^(\s.*|#.*|-(\s.*)?|[^\s:][^:]*:(\s.*)?)?$/

const ignored = (name: string) => name.startsWith('.') || name.startsWith('_')

/** Nome de arquivo ou pasta válido no Windows; pode devolver vazio. */
function safeName(typed: string): string {
  return typed
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .slice(0, MAX_NAME)
    .replace(/^[ .]+|[ .]+$/g, '')
    .replace(RESERVED, '$1-')
}

/** Cria com o primeiro nome livre: `nome`, `nome (2)`, `nome (3)`. */
function claim(dir: string, base: string, extension: string, create: (path: string) => void): string {
  const taken = new Set(readdirSync(dir).map((name) => name.toLowerCase()))
  for (let n = 1; ; n++) {
    const name = `${base}${n > 1 ? ` (${n})` : ''}${extension}`
    if (taken.has(name.toLowerCase())) continue
    try {
      create(join(dir, name))
      return name
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }
}

// Os nomes vêm da interface: só um item direto da pasta passa.
const plain = (name: string) => !/[\\/\0]/.test(name) && !name.startsWith('.')

export function subjectPath(root: string, subject: string): string {
  if (!plain(subject) || ignored(subject)) throw new Error('Invalid subject')
  return join(root, subject)
}

export function notePath(root: string, subject: string, file: string): string {
  if (!plain(file) || !/\.md$/i.test(file)) throw new Error('Invalid note')
  return join(subjectPath(root, subject), file)
}

function readText(path: string): string {
  if (statSync(path).size > MAX_BYTES) throw new Error('This note is larger than 1 MB.')
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(readFileSync(path))
  } catch (error) {
    if (error instanceof TypeError) throw new Error('This note is not UTF-8 text.')
    throw error
  }
}

function split(content: string): { header: string; body: string; created?: Date } {
  const match = FRONTMATTER.exec(content)
  const lines = match?.[1]?.split(/\r?\n/)
  if (!match || !lines?.every((line) => YAML_LINE.test(line))) {
    const header = content.startsWith('﻿') ? '﻿' : ''
    return { header, body: content.slice(header.length) }
  }
  const value = /^created:[ \t]*["']?([^"'\r\n]*?)["']?[ \t]*$/m.exec(match[1]!)?.[1]
  const created = new Date(value ?? '')
  return {
    header: match[0],
    body: content.slice(match[0].length),
    created: Number.isNaN(created.getTime()) ? undefined : created,
  }
}

function localParts(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  const offset = -date.getTimezoneOffset()
  return {
    day: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    hour: pad(date.getHours()),
    minute: pad(date.getMinutes()),
    second: pad(date.getSeconds()),
    zone: `${offset < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`,
  }
}

export function listSubjects(root: string): string[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !ignored(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en-US'))
}

// `.` e `_` no começo esconderiam o Assunto.
const subjectName = (typed: string) => safeName(typed.replace(/^[\s._]+/, ''))

export function createSubject(root: string, typed: string): string {
  const name = subjectName(typed)
  if (!name) throw new Error('Type a name for the subject.')
  return claim(root, name, '', (path) => mkdirSync(path))
}

/** A pasta inteira muda de nome, com `_generated/`; nome vazio mantém o atual. */
export function renameSubject(root: string, subject: string, typed: string): string {
  const path = subjectPath(root, subject)
  const name = subjectName(typed)
  if (!name || name === subject) return subject
  statSync(path)

  // Sem pasta vazia de reserva: o Windows não renomeia por cima dela. Mudar só maiúsculas não colide consigo.
  const taken = new Set(
    readdirSync(root)
      .filter((entry) => entry !== subject)
      .map((entry) => entry.toLowerCase()),
  )
  let next = name
  for (let n = 2; taken.has(next.toLowerCase()); n++) next = `${name} (${n})`
  renameSync(path, join(root, next))
  return next
}

// Erro de leitura sem mensagem própria (arquivo travado, só na nuvem) vira um motivo genérico.
const reason = (error: unknown) =>
  (error as NodeJS.ErrnoException).code
    ? `Couldn't read this note (${(error as NodeJS.ErrnoException).code}).`
    : (error as Error).message

function noteInfo(path: string, file: string): NoteInfo {
  let created: Date | undefined
  let unreadable: string | undefined
  let start = ''
  try {
    const content = split(readText(path))
    created = content.created
    start = preview(content.body)
  } catch (error) {
    // Ilegível continua na lista, com a data do arquivo e o motivo; nunca é alterada.
    unreadable = reason(error)
  }
  return {
    file,
    title: file.slice(0, -3),
    created: (created ?? statSync(path).mtime).toISOString(),
    ...(start && { preview: start }),
    ...(unreadable && { unreadable }),
  }
}

/** A pasta raiz existe? Nunca a cria. */
export function folderExists(root: string): boolean {
  try {
    return statSync(root).isDirectory()
  } catch {
    return false
  }
}

export function listNotes(root: string, subject: string): NoteInfo[] {
  const dir = subjectPath(root, subject)
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && plain(entry.name) && /\.md$/i.test(entry.name))
    .map((entry) => noteInfo(join(dir, entry.name), entry.name))
    .sort((a, b) => b.created.localeCompare(a.created) || b.file.localeCompare(a.file))
}

export function createNote(root: string, subject: string, now = new Date()): NoteInfo {
  const dir = subjectPath(root, subject)
  const { day, hour, minute, second, zone } = localParts(now)
  const content = `---\ncreated: ${day}T${hour}:${minute}:${second}${zone}\n---\n\n`
  const file = claim(dir, `${day} ${hour}.${minute}`, '.md', (path) => writeFileSync(path, content, { flag: 'wx' }))
  return noteInfo(join(dir, file), file)
}

/**
 * Texto que a Nota aberta não pode gravar (mudou por fora, ou sumiu): vai para `<título> (conflict).md`.
 * Recria a pasta do Assunto se ela sumiu; a pasta raiz nunca é recriada.
 */
export function saveConflict(root: string, subject: string, title: string, created: string, body: string): string {
  const dir = subjectPath(root, subject)
  try {
    mkdirSync(dir)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
  const name = safeName(title)
  if (!name) throw new Error('Invalid note')
  const content = `---\ncreated: ${created}\n---\n\n${body}`
  return claim(dir, `${name} (conflict)`, '.md', (path) => writeFileSync(path, content, { flag: 'wx' }))
}

export function readNote(root: string, subject: string, file: string): string {
  return split(readText(notePath(root, subject, file))).body.replace(/\r\n/g, '\n')
}

/**
 * Gravação atômica; o cabeçalho que está no disco é mantido como veio.
 * `seen` é o texto que o app viu por último: se o disco tem outro, nada é gravado (`changed`); sumida, `gone`.
 */
export function saveNote(root: string, subject: string, file: string, body: string, seen?: string): SaveOutcome {
  const path = notePath(root, subject, file)
  let current: string
  try {
    current = readText(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 'gone'
    throw error
  }
  const normal = (text: string) => text.replace(/\r\n/g, '\n')
  if (seen !== undefined && normal(split(current).body) !== normal(seen)) return 'changed'
  let { header } = split(current)
  const eol = current.includes('\r\n') ? '\r\n' : '\n'
  if (header.endsWith('---')) header += eol + eol

  // Não termina em `.md`: se sobrar de uma queda, o app ignora.
  const temp = join(subjectPath(root, subject), `.${randomUUID()}.tmp`)
  try {
    const handle = openSync(temp, 'wx')
    try {
      writeFileSync(handle, header + body.replace(/\r?\n/g, eol))
      fsyncSync(handle)
    } finally {
      closeSync(handle)
    }
    renameSync(temp, path)
  } finally {
    rmSync(temp, { force: true })
  }
  return 'saved'
}

/** Devolve o nome do arquivo depois da troca; título vazio mantém o atual. */
export function renameNote(root: string, subject: string, file: string, title: string): string {
  const path = notePath(root, subject, file)
  const dir = subjectPath(root, subject)
  const name = safeName(title).replace(/^\./, '')
  const extension = file.slice(-3)
  if (!name || name === file.slice(0, -3)) return file
  statSync(path)

  // Mudar só maiúsculas: no Windows o destino é o próprio arquivo.
  const next = `${name}${extension}`
  if (next.toLowerCase() === file.toLowerCase() && !readdirSync(dir).includes(next)) {
    renameSync(path, join(dir, next))
    return next
  }

  return moveInto(path, dir, name, extension)
}

/** Devolve o nome do arquivo no Assunto de destino, numerado se já houver outro igual. */
export function moveNote(root: string, subject: string, file: string, target: string): string {
  const path = notePath(root, subject, file)
  const dir = subjectPath(root, target)
  if (target === subject) return file
  statSync(path)
  return moveInto(path, dir, file.slice(0, -3), file.slice(-3))
}

// `rename` sobrescreve: primeiro reserva o destino com um arquivo vazio nosso.
function moveInto(path: string, dir: string, base: string, extension: string): string {
  return claim(dir, base, extension, (target) => {
    writeFileSync(target, '', { flag: 'wx' })
    try {
      renameSync(path, target)
    } catch (error) {
      rmSync(target, { force: true })
      throw error
    }
  })
}

/** Manda para a Lixeira (`shell.trashItem`). Excluir nunca tem outro caminho. */
export type Trash = (path: string) => Promise<void>

async function toTrash(path: string, trash: Trash): Promise<void> {
  try {
    await trash(path)
  } catch (error) {
    throw new Error(
      `Couldn't move it to the Recycle Bin, so nothing was deleted. ${(error as Error).message}`,
    )
  }
}

export const deleteNote = async (root: string, subject: string, file: string, trash: Trash) =>
  toTrash(notePath(root, subject, file), trash)

export const deleteSubject = async (root: string, subject: string, trash: Trash) =>
  toTrash(subjectPath(root, subject), trash)

// O cabeçalho exatamente como `createNote` escreve: nada que alguém tenha acrescentado.
const UNTOUCHED = /^---\r?\ncreated: [^\r\n]*\r?\n---\r?\n(\r?\n)?$/

/**
 * Apaga a Nota recém-criada e abandonada sem texto. Não é uma exclusão da pessoa e não passa
 * pela Lixeira; por isso confere no disco que não há nada a perder.
 */
export function discardNote(root: string, subject: string, file: string): boolean {
  const path = notePath(root, subject, file)
  const { header, body } = split(readText(path))
  if (body.trim() || !UNTOUCHED.test(header)) return false
  rmSync(path)
  return true
}
