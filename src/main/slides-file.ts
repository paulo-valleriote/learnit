// Slides em `_generated/Slides/` (spec, seções 3, 9 e 10): `slides.json` e um `.svg` por slide. Lidos a cada vez como
// não confiáveis: cada SVG passa pela lista de permissões, e o que falha vira "Invalid slide" na posição.
import { existsSync, lstatSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SLIDE_TYPES, type SlideInfo, type SlidesDoc } from '../shared/slides'
import { type GeneratedEntry, GENERATED_DIR, plainEntry, stageGenerated, writeNew } from './generated-file'
import { checkSvg, SVG_LIMITS } from './svg-safe'
import { subjectPath } from './notes'
import type { buildSlides } from './slides'

type BuiltSlides = ReturnType<typeof buildSlides>

export const SLIDES_FOLDER = 'Slides'
export const SLIDES_JSON = 'slides.json'
const MAX_JSON = 1024 * 1024
const SVG_FILE = /^\d{2}\.svg$/

const broken = (): SlidesDoc => ({ broken: true, sources: [], slides: [], flags: [] })
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const ints = (value: unknown): value is number[] => Array.isArray(value) && value.every((n) => Number.isInteger(n))

/**
 * Lê `slides.json` e confere a forma. Qualquer coisa fora dela (ou JSON que não abre) é `broken`: a interface mostra
 * "Generate again". `svgOf` devolve o conteúdo de cada arquivo, ou `undefined` se não existe.
 */
export function slidesFromJson(json: string, svgOf: (file: string) => string | undefined): SlidesDoc {
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    return broken()
  }
  if (!isObject(value) || !Array.isArray(value.notes) || !Array.isArray(value.slides) || !Array.isArray(value.avisos)) return broken()
  const notes = value.notes as unknown[]
  if (!notes.every((note) => isObject(note) && Number.isInteger(note.n) && typeof note.file === 'string' && (note.hash === undefined || typeof note.hash === 'string'))) {
    return broken()
  }
  const slides: SlideInfo[] = []
  for (const item of value.slides as unknown[]) {
    if (!isObject(item) || typeof item.file !== 'string' || !SVG_FILE.test(item.file)) return broken()
    if (!SLIDE_TYPES.includes(item.tipo as SlideInfo['tipo']) || typeof item.titulo !== 'string' || typeof item.revisao !== 'boolean' || !ints(item.fontes)) {
      return broken()
    }
    const checked = item.invalido === true ? undefined : checkSvg(svgOf(item.file) ?? '')
    slides.push({
      file: item.file,
      tipo: item.tipo as SlideInfo['tipo'],
      titulo: item.titulo,
      revisao: item.revisao,
      fontes: item.fontes as number[],
      ...(checked?.ok ? { svg: checked.svg } : { invalid: true as const }),
    })
  }
  const flags = value.avisos as unknown[]
  if (!flags.every((flag) => isObject(flag) && typeof flag.tipo === 'string' && ints(flag.notas))) return broken()
  return {
    generated: typeof value.generated === 'string' ? value.generated : undefined,
    model: typeof value.model === 'string' ? value.model : undefined,
    sources: (notes as { n: number; file: string; hash?: string }[]).map(({ n, file, hash }) => ({ n, file, hash })),
    slides,
    flags: flags as SlidesDoc['flags'],
    recusa: typeof value.recusa === 'string' && value.recusa !== '' ? value.recusa : undefined,
  }
}

const slidesPath = (root: string, subject: string) => join(subjectPath(root, subject), GENERATED_DIR, SLIDES_FOLDER)

/** Conjunto de Slides do Assunto; `undefined` se nunca foi gerado. Nada é escrito aqui. */
export function readSlides(root: string, subject: string): SlidesDoc | undefined {
  const dir = slidesPath(root, subject)
  if (plainEntry(dir) === 'link') return broken()
  if (plainEntry(dir) === 'missing') return undefined
  const jsonPath = join(dir, SLIDES_JSON)
  if (plainEntry(jsonPath) !== 'plain' || lstatSync(jsonPath).size > MAX_JSON) return broken()
  return slidesFromJson(readFileSync(jsonPath, 'utf8'), (file) => {
    const path = join(dir, file)
    if (plainEntry(path) !== 'plain' || lstatSync(path).size > SVG_LIMITS.bytes) return undefined
    return readFileSync(path, 'utf8')
  })
}

/** Monta o conjunto (JSON e SVGs) numa pasta temporária, sem tocar no anterior. */
export function stageSlides(root: string, subject: string, built: BuiltSlides): string {
  return stageGenerated(root, subject, SLIDES_FOLDER, (target) => {
    mkdirSync(target)
    for (const [file, svg] of Object.entries(built.svgs)) writeNew(join(target, file), svg)
    writeNew(join(target, SLIDES_JSON), built.json)
  })
}

/** Montagem completa: o JSON abre e cada slide que não é "invalido" tem o arquivo. Usada na abertura. */
export const SLIDES_ENTRY: GeneratedEntry = {
  name: SLIDES_FOLDER,
  complete: (path) => {
    try {
      const value = JSON.parse(readFileSync(join(path, SLIDES_JSON), 'utf8')) as { slides?: { file: string; invalido?: boolean }[] }
      return (value.slides ?? []).every((slide) => slide.invalido === true || existsSync(join(path, slide.file)))
    } catch {
      return false
    }
  },
}
