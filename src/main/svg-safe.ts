// SVG de Slides (spec, seção 10): não confiável na geração e a cada leitura. Um analisador de XML de verdade (com
// namespaces e entidades restritas) monta a árvore; a lista de permissões confere elementos, atributos, CSS e limites.
// Violação recusa o SVG inteiro, sem saneamento. A saída é reescrita a partir da árvore conferida (canônica).

export const SVG_NS = 'http://www.w3.org/2000/svg'
export const SVG_VIEWBOX = '0 0 1280 720'
/** Limites de um slide (spec, seção 10): 300 KB, 5.000 elementos e 32 níveis. */
export const SVG_LIMITS = { bytes: 300 * 1024, elements: 5000, depth: 32 }

const ELEMENTS = new Set([
  'svg', 'g', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'text', 'tspan', 'defs',
  'linearGradient', 'radialGradient', 'stop', 'marker', 'clipPath', 'title', 'style',
])

// Propriedades de apresentação: valem como atributo e como CSS (lista fixa).
const PRESENTATION = [
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin',
  'stroke-dasharray', 'stroke-miterlimit', 'opacity', 'font-family', 'font-size', 'font-weight', 'font-style',
  'text-anchor', 'dominant-baseline', 'letter-spacing', 'clip-rule', 'visibility', 'display',
]
const CSS_PROPERTIES = new Set(PRESENTATION)

const ATTRIBUTES = new Set([
  ...PRESENTATION,
  'x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'x2', 'y1', 'y2', 'points', 'd', 'viewBox',
  'preserveAspectRatio', 'transform', 'dx', 'dy', 'rotate', 'textLength', 'lengthAdjust', 'id', 'class', 'style',
  'href', 'version', 'xmlns', 'offset', 'stop-color', 'stop-opacity', 'gradientUnits', 'gradientTransform', 'fx', 'fy',
  'refX', 'refY', 'markerWidth', 'markerHeight', 'markerUnits', 'orient', 'clipPathUnits', 'pathLength', 'xml:space',
])

// Caracteres que nunca aparecem num valor permitido (CSS, marcação ou escape).
const UNSAFE = /[<>@\\{};]/
const INTERNAL_URL = /^url\(#[\w-]+\)$/
const CLASS_SELECTOR = /^\.[A-Za-z_][\w-]*(\s*,\s*\.[A-Za-z_][\w-]*)*$/
const ENTITY = /&(?:(amp|lt|gt|quot|apos)|#([0-9]{1,7})|#x([0-9a-fA-F]{1,6}));/y
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const NAME = /^[A-Za-z_][\w.:-]*$/
// Caracteres que o XML 1.0 não aceita e surrogates soltos (linear: um caractere por vez).
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

/** Tira o que o XML não aceita (usado no texto que o código desenha). */
export const stripXmlControls = (text: string): string => text.replace(CONTROL, '')

/** Caractere permitido pelo XML 1.0 (Char). */
const xmlChar = (code: number): boolean =>
  code === 9 || code === 10 || code === 13 || (code >= 0x20 && code <= 0xd7ff) || (code >= 0xe000 && code <= 0xfffd) || (code >= 0x10000 && code <= 0x10ffff)

class Reject extends Error {}
function fail(reason: string): never {
  throw new Reject(reason)
}

export type SvgCheck = { ok: true; svg: string } | { ok: false; reason: string }

interface Element {
  kind: 'element'
  name: string
  local: string
  ns: string
  attrs: { name: string; value: string }[]
  children: (Element | Text)[]
}
interface Text {
  kind: 'text'
  text: string
}

/** Texto com entidades: só as predefinidas e referências numéricas válidas. `&` solto recusa o SVG. */
function decode(raw: string): string {
  let out = ''
  for (let at = 0; at < raw.length; ) {
    if (raw[at] !== '&') {
      out += raw[at++]
      continue
    }
    ENTITY.lastIndex = at
    const match = ENTITY.exec(raw)
    if (!match) fail('entidade não permitida')
    const [whole, named, decimal, hex] = match
    const code = decimal !== undefined ? Number(decimal) : hex !== undefined ? parseInt(hex, 16) : NaN
    if (named !== undefined) out += NAMED[named]
    else if (xmlChar(code)) out += String.fromCodePoint(code)
    else fail('referência numérica inválida')
    at += whole.length
  }
  return out
}

/** Árvore XML: sem DOCTYPE, sem instruções além da declaração, comentários ignorados, CDATA como texto. */
function parse(source: string): Element {
  let at = 0
  const stack: Element[] = []
  // Escopo de namespaces de cada elemento aberto (prefixo -> URI); `''` é o padrão.
  const scopes: Map<string, string>[] = [new Map()]
  let root: Element | undefined
  let count = 0
  const head = /^\s*<\?xml\s[^?]*\?>/.exec(source)
  if (head) at = head[0].length

  while (at < source.length) {
    if (source[at] !== '<') {
      const next = source.indexOf('<', at)
      const end = next === -1 ? source.length : next
      const raw = source.slice(at, end)
      if (stack.length === 0) {
        if (raw.trim() !== '') fail('texto fora do elemento raiz')
      } else stack.at(-1)!.children.push({ kind: 'text', text: decode(raw) })
      at = end
      continue
    }
    if (source.startsWith('<!--', at)) {
      const end = source.indexOf('-->', at + 4)
      if (end === -1) fail('comentário sem fim')
      at = end + 3
      continue
    }
    if (source.startsWith('<![CDATA[', at)) {
      const end = source.indexOf(']]>', at + 9)
      if (end === -1 || stack.length === 0) fail('CDATA inválido')
      stack.at(-1)!.children.push({ kind: 'text', text: source.slice(at + 9, end) })
      at = end + 3
      continue
    }
    if (source.startsWith('<!', at) || source.startsWith('<?', at)) fail('declaração ou instrução não permitida')
    if (source.startsWith('</', at)) {
      const close = /<\/([^\s>]+)\s*>/y
      close.lastIndex = at
      const match = close.exec(source)
      if (!match || stack.length === 0 || stack.at(-1)!.name !== match[1]) fail('tag de fechamento inválida')
      stack.pop()
      scopes.pop()
      at += match[0].length
      continue
    }
    const open = /<([^\s/>]+)/y
    open.lastIndex = at
    const match = open.exec(source)
    if (!match || !NAME.test(match[1]!)) fail('tag inválida')
    at += match[0].length
    const attrs: { name: string; value: string }[] = []
    const names = new Set<string>()
    const attr = /\s+([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y
    for (;;) {
      attr.lastIndex = at
      const found = attr.exec(source)
      if (!found) break
      const value = found[2] ?? found[3] ?? ''
      if (value.includes('<')) fail('atributo inválido')
      if (names.has(found[1]!)) fail('atributo repetido')
      names.add(found[1]!)
      attrs.push({ name: found[1]!, value: decode(value) })
      at = attr.lastIndex
    }
    const rest = /\s*(\/?)>/y
    rest.lastIndex = at
    const end = rest.exec(source)
    if (!end) fail('tag sem fechamento')
    at = rest.lastIndex

    const name = match[1]!
    const scope = new Map(scopes.at(-1))
    for (const item of attrs) {
      if (item.name === 'xmlns') scope.set('', item.value)
      else if (item.name.startsWith('xmlns:')) scope.set(item.name.slice(6), item.value)
    }
    const colon = name.indexOf(':')
    const prefix = colon === -1 ? '' : name.slice(0, colon)
    const local = colon === -1 ? name : name.slice(colon + 1)
    const ns = scope.get(prefix) ?? ''
    const element: Element = { kind: 'element', name, local, ns, attrs, children: [] }
    count++
    if (count > SVG_LIMITS.elements) fail('muitos elementos')
    if (stack.length === 0) {
      if (root) fail('mais de um elemento raiz')
      root = element
    } else stack.at(-1)!.children.push(element)
    if (stack.length + 1 > SVG_LIMITS.depth) fail('profundidade demais')
    if (!end[1]) {
      stack.push(element)
      scopes.push(scope)
    }
  }
  if (stack.length > 0 || !root) fail('XML incompleto')
  return root
}

// Sem regex: cada declaração é partida no primeiro `:` (um passo linear, sem retrocesso).
function checkDeclarations(text: string): void {
  for (const declaration of text.split(';')) {
    const trimmed = declaration.trim()
    if (trimmed === '') continue
    const colon = trimmed.indexOf(':')
    const property = colon === -1 ? '' : trimmed.slice(0, colon).trim().toLowerCase()
    if (!CSS_PROPERTIES.has(property)) fail(`propriedade CSS não permitida: ${property || '?'}`)
    const value = trimmed.slice(colon + 1).trim()
    if (value === '') fail('valor CSS vazio')
    checkValue(value)
  }
}

function checkValue(value: string): void {
  if (UNSAFE.test(value) || /\/\*|\*\//.test(value)) fail('valor não permitido')
  if (/url\(/i.test(value) && !INTERNAL_URL.test(value.trim())) fail('url externa não permitida')
}

function checkSheet(text: string): void {
  for (const rule of text.split('}')) {
    if (rule.trim() === '') continue
    const at = rule.indexOf('{')
    if (at === -1) fail('CSS inválido')
    const selector = rule.slice(0, at).trim()
    if (!CLASS_SELECTOR.test(selector)) fail('seletor não permitido')
    checkDeclarations(rule.slice(at + 1))
  }
}

function checkAttribute(name: string, value: string): void {
  if (name === 'xml:space') return value === 'preserve' || value === 'default' ? undefined : fail('xml:space inválido')
  if (!ATTRIBUTES.has(name)) fail(`atributo não permitido: ${name}`)
  if (name === 'href') return /^#[\w-]+$/.test(value) ? undefined : fail('href só para fragmento')
  if (name === 'style') return checkDeclarations(value)
  if (name === 'class') return /^[\w\s-]*$/.test(value) ? undefined : fail('class inválida')
  checkValue(value)
}

function check(element: Element, root: boolean): void {
  if (element.ns !== SVG_NS || !ELEMENTS.has(element.local)) fail(`elemento não permitido: ${element.name}`)
  if (root && element.local !== 'svg') fail('a raiz precisa ser svg')
  for (const item of element.attrs) {
    if (item.name.startsWith('xmlns')) {
      // Só a declaração padrão, com o namespace do SVG: prefixos e outros namespaces são recusados.
      if (item.name !== 'xmlns' || item.value !== SVG_NS) fail('namespace não permitido')
      continue
    }
    if (item.name.includes(':') && item.name !== 'xml:space') fail(`atributo com prefixo: ${item.name}`)
    checkAttribute(item.name, item.value)
  }
  const elements = element.children.filter((child): child is Element => child.kind === 'element')
  if (element.local === 'style') {
    if (elements.length) fail('style com elementos')
    checkSheet(element.children.map((child) => (child.kind === 'text' ? child.text : '')).join(''))
  }
  for (const child of elements) check(child, false)
}

function write(element: Element, root: boolean): string {
  const attrs = element.attrs.filter((item) => item.name !== 'xmlns' && !item.name.startsWith('xmlns:'))
  const head = root ? ` xmlns="${SVG_NS}"` : ''
  const body = attrs.map((item) => ` ${item.name}="${escape(item.value, true)}"`).join('')
  if (element.children.length === 0) return `<${element.local}${head}${body}/>`
  const inside = element.children
    .map((child) => (child.kind === 'text' ? escape(child.text, false) : write(child, false)))
    .join('')
  return `<${element.local}${head}${body}>${inside}</${element.local}>`
}

const escape = (text: string, attribute: boolean) => {
  const out = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return attribute ? out.replace(/"/g, '&quot;') : out
}

/** Confere e reescreve. Qualquer violação recusa o SVG com o motivo (sem saneamento). */
export function checkSvg(source: string): SvgCheck {
  if (Buffer.byteLength(source, 'utf8') > SVG_LIMITS.bytes) return { ok: false, reason: 'SVG grande demais (tamanho)' }
  // Caractere que o XML não aceita (ou surrogate solto) recusa o SVG inteiro, sem remover nada.
  CONTROL.lastIndex = 0
  if (CONTROL.test(source)) return { ok: false, reason: 'caractere de controle não permitido' }
  try {
    const root = parse(source)
    check(root, true)
    const viewBox = root.attrs.find((item) => item.name === 'viewBox')?.value ?? ''
    if (viewBox.trim().split(/[\s,]+/).join(' ') !== SVG_VIEWBOX) fail('viewBox precisa ser 0 0 1280 720')
    return { ok: true, svg: write(root, true) }
  } catch (error) {
    if (error instanceof Reject) return { ok: false, reason: error.message }
    throw error
  }
}
