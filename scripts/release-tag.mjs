// Confere a tag `v*` com o package.json antes do release (spec, seção 13).
// Uso no workflow: node scripts/release-tag.mjs <tag> ; grava prerelease=... em GITHUB_OUTPUT, se existir.
import { readFileSync, appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?$/
const FIRST = [0, 1, 0]

/** Versão do release a partir da tag; lança se a tag não bater com o package.json ou a versão for baixa. */
export function releaseFor(tag, packageVersion) {
  if (!tag.startsWith('v')) throw new Error(`tag "${tag}" precisa começar com v e ser SemVer`)
  const version = tag.slice(1)
  const match = SEMVER.exec(version)
  if (!match) throw new Error(`tag "${tag}" não é SemVer`)
  if (version !== packageVersion) throw new Error(`tag ${tag} não bate com package.json (${packageVersion})`)
  const [major, minor, patch] = match.slice(1, 4).map(Number)
  if (compare([major, minor, patch], FIRST) < 0) throw new Error(`versão ${version} abaixo de 0.1.0`)
  return { version, prerelease: major === 0 || match[4] !== undefined }
}

function compare(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}

// Só roda como script; o teste importa as funções.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const tag = process.argv[2]
  if (!tag) throw new Error('uso: node scripts/release-tag.mjs <tag>')
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const { version, prerelease } = releaseFor(tag, pkg.version)
  console.log(`release ${version}, pre-release: ${prerelease}`)
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\nprerelease=${prerelease}\n`)
}
