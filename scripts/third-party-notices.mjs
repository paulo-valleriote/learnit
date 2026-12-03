// Gera THIRD_PARTY_NOTICES.md e .txt a partir do que vai no instalador (spec, seção 13).
// Cada componente traz licença, aviso de copyright e o texto lido do próprio pacote instalado.
// Falha se faltar licença conhecida, texto ou copyright: o build para.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

// Licenças aceitas. Qualquer outra (ou ausente) quebra o build.
const ALLOWED = new Set([
  'MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD', 'BlueOak-1.0.0', 'CC-BY-4.0',
  // Runtime do Visual C++: termos de redistribuição da Microsoft, não um arquivo de licença.
  'LicenseRef-Microsoft-Redistributable',
])

// Exceções explícitas: componente sem texto localizável no instalado. Cada uma tem o motivo no código.
const EXCEPTIONS = {
  '@fluentui/svg-icons': {
    text: 'package.json declares MIT; the package ships no license file. Upstream repository: https://github.com/microsoft/fluentui-system-icons',
    reason: 'o pacote declara MIT no package.json e não traz arquivo de licença',
  },
  'Microsoft Visual C++ runtime': {
    text: 'These DLLs (vcruntime140, vcruntime140_1, msvcp140, vcomp140) are redistributed under the Microsoft Visual C++ Redistributable terms. The terms are not shipped as a file in the installer; see https://learn.microsoft.com/cpp/windows/redistributing-visual-cpp-files',
    reason: 'o redistribuível da Microsoft não traz arquivo de licença no instalado',
  },
}

/** Pacotes de produção (não marcados como dev) do package-lock, com o caminho em node_modules. */
export function productionPackages(lock) {
  return Object.entries(lock.packages)
    .filter(([path, info]) => path !== '' && !info.dev)
    .map(([path, info]) => ({ name: path.split('node_modules/').pop(), version: info.version, path }))
}

/** Devolve a licença como veio, se for conhecida; senão lança. Aceita expressão com OR/AND e parênteses. */
export function checkLicense(license) {
  const text = typeof license === 'object' && license ? license.type : license
  if (!text) throw new Error('sem licença declarada')
  const ids = text.split(/\s+(?:OR|AND)\s+|[()]/).map((s) => s.trim()).filter(Boolean)
  if (ids.length === 0 || ids.some((id) => !ALLOWED.has(id))) throw new Error(`licença "${text}" não reconhecida`)
  return text
}

/** Arquivos da pasta de um pacote que são licença, aviso ou copyright (LICENSE, LICENCE, COPYING, NOTICE e variantes). */
export function licenseFileNames(names) {
  return names.filter((n) => /^(licen[cs]e|copying|notice)([.-].*)?$/i.test(n)).sort()
}

/** Confere que o componente traz texto e copyright; exceção explícita dispensa, com motivo. */
export function requireTexts(component) {
  const id = `${component.name}@${component.version}`
  if (component.exception) return component
  if (component.texts.length === 0) throw new Error(`${id}: sem texto de licença no instalado`)
  if (!component.texts.some((t) => /copyright|©/i.test(t.text))) throw new Error(`${id}: sem aviso de copyright no texto`)
  return component
}

/** Markdown com um bloco por componente: cabeçalho, licença e textos completos. Qualquer falha lança. */
export function buildNotices(components) {
  const lines = [
    '# Third-party notices',
    '',
    'Components distributed with learn it, with their license texts. Generated at build time.',
    'Electron and Chromium texts ship next to the app as `LICENSES.chromium.html`.',
    '',
    'Summary:',
    '',
  ]
  const checked = components.map((c) => {
    let license
    try {
      license = checkLicense(c.license)
    } catch (error) {
      throw new Error(`${c.name}@${c.version}: ${error.message}`)
    }
    requireTexts({ ...c, license })
    return { ...c, license }
  })
  for (const c of checked) lines.push(`- ${c.name} ${c.version}: ${c.license}${c.note ? ` (${c.note})` : ''}`)
  for (const c of checked) {
    lines.push('', `## ${c.name} ${c.version}`, '', `License: ${c.license}`)
    if (c.note) lines.push(`Note: ${c.note}`)
    if (c.exception) lines.push('', c.exception)
    for (const t of c.texts) lines.push('', `### ${t.file}`, '', '````text', t.text.trimEnd(), '````')
  }
  return lines.join('\n') + '\n'
}

/** Lê os textos de um pacote instalado: arquivos de licença da pasta. */
function packageTexts(dir) {
  return licenseFileNames(readdirSync(dir)).map((file) => ({ file, text: readFileSync(join(dir, file), 'utf8') }))
}

/** Componentes de fato distribuídos: dependências de produção, Electron e o motor. */
export function collectComponents(root = ROOT) {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
  const readPkg = (path) => JSON.parse(readFileSync(join(root, path, 'package.json'), 'utf8'))
  const deps = productionPackages(lock).map((p) => {
    const info = readPkg(p.path)
    const texts = packageTexts(join(root, p.path))
    const exception = texts.length === 0 && EXCEPTIONS[p.name] ? EXCEPTIONS[p.name].text : undefined
    return { name: p.name, version: p.version, license: info.license, texts, exception }
  })
  const electron = readPkg('node_modules/electron')
  const electronDir = join(root, 'node_modules/electron/dist')
  const versions = JSON.parse(readFileSync(join(root, 'engine/versions.json'), 'utf8'))
  const whisperText = readFileSync(join(root, 'engine/LICENSE-whisper.cpp.txt'), 'utf8')
  return [
    ...deps,
    {
      name: 'electron',
      version: electron.version,
      license: electron.license,
      note: 'Chromium: see LICENSES.chromium.html',
      texts: [{ file: 'LICENSE', text: readFileSync(join(electronDir, 'LICENSE'), 'utf8') }],
    },
    {
      name: 'whisper.cpp',
      version: versions.whisper.version,
      license: versions.whisper.license,
      note: 'transcription engine (ggml is part of the same source tree)',
      texts: [{ file: 'LICENSE-whisper.cpp.txt', text: whisperText }],
    },
    {
      name: 'Microsoft Visual C++ runtime',
      version: 'redistributable',
      license: 'LicenseRef-Microsoft-Redistributable',
      note: 'DLLs shipped next to the engine',
      texts: [],
      exception: EXCEPTIONS['Microsoft Visual C++ runtime'].text,
    },
  ]
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const md = buildNotices(collectComponents())
  mkdirSync(join(ROOT, 'dist'), { recursive: true })
  // .txt para o item Licenses abrir em qualquer PC, mesmo sem app para .md.
  writeFileSync(join(ROOT, 'dist', 'THIRD_PARTY_NOTICES.md'), md)
  writeFileSync(join(ROOT, 'dist', 'THIRD_PARTY_NOTICES.txt'), md)
  console.log(`avisos de terceiros: ${join(ROOT, 'dist')}`)
}
