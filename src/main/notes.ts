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
import type { NoteInfo } from '../shared/api'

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

function subjectPath(root: string, subject: string): string {
  if (!plain(subject) || ignored(subject)) throw new Error('Invalid subject')
  return join(root, subject)
}

function notePath(root: string, subject: string, file: string): string {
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

export function createSubject(root: string, typed: string): string {
  // `.` e `_` no começo esconderiam o Assunto.
  const name = safeName(typed.replace(/^[\s._]+/, ''))
  if (!name) throw new Error('Type a name for the subject.')
  return claim(root, name, '', (path) => mkdirSync(path))
}

function noteInfo(path: string, file: string): NoteInfo {
  let created: Date | undefined
  try {
    created = split(readText(path)).created
  } catch {
    // Ilegível continua na lista, com a data do arquivo.
  }
  return { file, title: file.slice(0, -3), created: (created ?? statSync(path).mtime).toISOString() }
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

export function readNote(root: string, subject: string, file: string): string {
  return split(readText(notePath(root, subject, file))).body.replace(/\r\n/g, '\n')
}

/** Gravação atômica; o cabeçalho que está no disco é mantido como veio. */
export function saveNote(root: string, subject: string, file: string, body: string): void {
  const path = notePath(root, subject, file)
  const current = readText(path)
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

  // `rename` sobrescreve: primeiro reserva o destino com um arquivo vazio nosso.
  return claim(dir, name, extension, (target) => {
    writeFileSync(target, '', { flag: 'wx' })
    try {
      renameSync(path, target)
    } catch (error) {
      rmSync(target, { force: true })
      throw error
    }
  })
}
