// Slides em `_generated/Slides/` (spec, seções 3, 9 e 10): `slides.json` e um `.svg` por slide. Lidos a cada vez como
// não confiáveis: cada SVG passa pela lista de permissões, e o que falha vira "Invalid slide" na posição.
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SLIDE_TYPES, type SlideInfo, type SlidesDoc } from '../shared/slides'
import { type GeneratedEntry, GENERATED_DIR, plainEntry, stageGenerated, writeNew } from './generated-file'
import { checkSvg, SVG_LIMITS, type SvgCheck } from './svg-safe'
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

interface Shape {
  generated?: string
  model?: string
  idioma?: string
  recusa?: string
  notes: { n: number; file: string; hash?: string }[]
  slides: { file: string; tipo: SlideInfo['tipo']; titulo: string; texto: string; revisao: boolean; fontes: number[]; invalido?: boolean }[]
  avisos: SlidesDoc['flags']
}

/** Forma de `slides.json`, sem ler os SVG. Nome de arquivo pela mesma regra da leitura; qualquer outra coisa é `undefined`. */
export function parseShape(json: string): Shape | undefined {
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    return undefined
  }
  if (!isObject(value) || !Array.isArray(value.notes) || !Array.isArray(value.slides) || !Array.isArray(value.avisos)) return undefined
  const notes = value.notes as unknown[]
  if (!notes.every((note) => isObject(note) && Number.isInteger(note.n) && typeof note.file === 'string' && (note.hash === undefined || typeof note.hash === 'string'))) {
    return undefined
  }
  const slides: Shape['slides'] = []
  for (const item of value.slides as unknown[]) {
    if (!isObject(item) || typeof item.file !== 'string' || !SVG_FILE.test(item.file)) return undefined
    if (!SLIDE_TYPES.includes(item.tipo as SlideInfo['tipo']) || typeof item.titulo !== 'string' || typeof item.revisao !== 'boolean' || !ints(item.fontes)) {
      return undefined
    }
    slides.push({
      file: item.file,
      tipo: item.tipo as SlideInfo['tipo'],
      titulo: item.titulo,
      texto: typeof item.texto === 'string' ? item.texto : '',
      revisao: item.revisao,
      fontes: item.fontes as number[],
      invalido: item.invalido === true,
    })
  }
  const flags = value.avisos as unknown[]
  if (!flags.every((flag) => isObject(flag) && typeof flag.tipo === 'string' && ints(flag.notas))) return undefined
  return {
    generated: typeof value.generated === 'string' ? value.generated : undefined,
    model: typeof value.model === 'string' ? value.model : undefined,
    idioma: typeof value.idioma === 'string' ? value.idioma : undefined,
    recusa: typeof value.recusa === 'string' && value.recusa !== '' ? value.recusa : undefined,
    notes: notes as Shape['notes'],
    slides,
    avisos: flags as SlidesDoc['flags'],
  }
}

// Veredito por conteúdo (hash do que foi lido agora): arquivo editado é conferido de novo; igual, reaproveita.
const VERDICTS = new Map<string, SvgCheck>()
const MAX_VERDICTS = 256
function verdict(content: string): SvgCheck {
  const key = createHash('sha256').update(content).digest('hex')
  const known = VERDICTS.get(key)
  if (known) return known
  const checked = checkSvg(content)
  VERDICTS.set(key, checked)
  if (VERDICTS.size > MAX_VERDICTS) VERDICTS.delete(VERDICTS.keys().next().value!)
  return checked
}

/**
 * Lê `slides.json` e confere a forma. Qualquer coisa fora dela (ou JSON que não abre) é `broken`: a interface mostra
 * "Generate again". `svgOf` devolve o conteúdo de cada arquivo, ou `undefined` se não existe.
 */
export function slidesFromJson(json: string, svgOf: (file: string) => string | undefined): SlidesDoc {
  const shape = parseShape(json)
  if (!shape) return broken()
  const slides: SlideInfo[] = shape.slides.map((item) => {
    const checked = item.invalido ? undefined : verdict(svgOf(item.file) ?? '')
    return {
      file: item.file,
      tipo: item.tipo,
      titulo: item.titulo,
      texto: item.texto,
      revisao: item.revisao,
      fontes: item.fontes,
      ...(checked?.ok ? { svg: checked.svg } : { invalid: true as const }),
    }
  })
  return {
    generated: shape.generated,
    model: shape.model,
    idioma: shape.idioma,
    sources: shape.notes.map(({ n, file, hash }) => ({ n, file, hash })),
    slides,
    flags: shape.avisos,
    recusa: shape.recusa,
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

/** Montagem completa: o JSON abre (mesma forma da leitura) e cada slide que não é "invalido" tem o arquivo. */
export const SLIDES_ENTRY: GeneratedEntry = {
  name: SLIDES_FOLDER,
  complete: (path) => {
    try {
      const shape = parseShape(readFileSync(join(path, SLIDES_JSON), 'utf8'))
      return !!shape && shape.slides.every((slide) => slide.invalido || existsSync(join(path, slide.file)))
    } catch {
      return false
    }
  },
}
