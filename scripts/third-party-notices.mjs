// Gera THIRD_PARTY_NOTICES.md a partir do que vai no instalador (spec, seção 13).
// Falha se algum componente não tiver licença conhecida: o build para.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

// Licenças aceitas. Qualquer outra (ou ausente) quebra o build.
const ALLOWED = new Set([
  'MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD', 'BlueOak-1.0.0', 'CC-BY-4.0',
  // Runtime do Visual C++ redistribuído com o motor: termos próprios da Microsoft para redistribuição.
  'LicenseRef-Microsoft-Redistributable',
])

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

/** Markdown com uma linha por componente. Qualquer licença inválida lança, com o nome do componente. */
export function buildNotices(components) {
  const lines = [
    '# Third-party notices',
    '',
    'Components distributed with learn it, with their licenses. Generated at build time.',
    'Electron and Chromium texts ship next to the app as `LICENSES.chromium.html`.',
    '',
  ]
  for (const c of components) {
    let license
    try {
      license = checkLicense(c.license)
    } catch (error) {
      throw new Error(`${c.name}@${c.version}: ${error.message}`)
    }
    lines.push(`- ${c.name} ${c.version}: ${license}${c.note ? ` (${c.note})` : ''}`)
  }
  return lines.join('\n') + '\n'
}

/** Componentes de fato distribuídos: dependências de produção, Electron e o motor (versions.json). */
export function collectComponents(root = ROOT) {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
  const read = (path) => JSON.parse(readFileSync(join(root, path, 'package.json'), 'utf8'))
  const deps = productionPackages(lock).map((p) => {
    const info = read(p.path)
    return { name: p.name, version: p.version, license: info.license }
  })
  const electron = read('node_modules/electron')
  const versions = JSON.parse(readFileSync(join(root, 'engine/versions.json'), 'utf8'))
  return [
    ...deps,
    { name: 'electron', version: electron.version, license: electron.license, note: 'Chromium: see LICENSES.chromium.html' },
    { name: 'whisper.cpp', version: versions.whisper.version, license: versions.whisper.license, note: 'transcription engine; license text in LICENSE-whisper.cpp.txt' },
    { name: 'Microsoft Visual C++ runtime', version: 'redistributable', license: 'LicenseRef-Microsoft-Redistributable', note: 'DLLs shipped next to the engine' },
  ]
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = join(ROOT, 'dist', 'THIRD_PARTY_NOTICES.md')
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, buildNotices(collectComponents()))
  console.log(`avisos de terceiros: ${out}`)
}
