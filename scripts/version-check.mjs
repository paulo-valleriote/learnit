// Confere o incremento de versão de um PR (AGENTS.md, "Versioning").
// Uso no workflow: PR_TITLE="..." node scripts/version-check.mjs <base>
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'

const TITLE = /^([a-z]+)(?:\(([^)]*)\))?(!)?: /
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

/** Se a mudança chega ao instalador: pelos arquivos e pelos campos do package.json. */
export function reachesApp(files, basePkg, headPkg) {
  const shipped = files.some(
    (f) =>
      f.startsWith('build/') ||
      (f.startsWith('src/') && !/\.test\.tsx?$/.test(f)) ||
      (f.startsWith('engine/') && !f.startsWith('engine/test/')),
  )
  const fields = (pkg) => [pkg.dependencies, pkg.build, pkg.devDependencies?.electron]
  return shipped || !isDeepStrictEqual(fields(basePkg), fields(headPkg))
}

function bump(version, level) {
  const match = VERSION.exec(version)
  if (!match) throw new Error(`versão "${version}" não é x.y.z`)
  const [major, minor, patch] = match.slice(1).map(Number)
  if (level === 'major') return `${major + 1}.0.0`
  if (level === 'minor') return `${major}.${minor + 1}.0`
  return `${major}.${minor}.${patch + 1}`
}

/** Lança se a versão do PR não for a que o título e os arquivos pedem. */
export function checkVersion({ title, files, basePkg, headPkg }) {
  const base = basePkg.version
  const head = headPkg.version
  const match = TITLE.exec(title)
  const [, type, scope, breaking] = match ?? []

  // Saída manual do autor, por exemplo para declarar a 1.0.0.
  if (type === 'chore' && scope === 'release') {
    const next = ['patch', 'minor', 'major'].map((level) => bump(base, level))
    if (!next.includes(head)) throw new Error(`chore(release) de ${base} precisa ir para ${next.join(', ')}; está ${head}`)
    return head
  }

  if (!reachesApp(files, basePkg, headPkg)) {
    if (head !== base) throw new Error(`o PR não chega ao app: a versão deve continuar ${base}, está ${head}`)
    return head
  }

  if (!match) throw new Error(`título "${title}" precisa começar com tipo: (feat:, fix:, feat!: ...)`)
  // Em 0.x, breaking change sobe o minor; a 1.0.0 é decisão do autor.
  const level = breaking ? (base.startsWith('0.') ? 'minor' : 'major') : type === 'feat' ? 'minor' : 'patch'
  const expected = bump(base, level)
  if (head !== expected) throw new Error(`"${title}" pede ${level}: de ${base} para ${expected}, está ${head}`)
  return head
}

/** O package-lock.json repete a versão em dois lugares. */
export function checkLock(version, lock) {
  if (lock.version !== version || lock.packages?.['']?.version !== version) {
    throw new Error(`package-lock.json não está em ${version}; rode npm version <x.y.z> --no-git-tag-version`)
  }
}

// Só roda como script; o teste importa as funções.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const base = process.argv[2]
  const title = process.env.PR_TITLE
  if (!base || !title) throw new Error('uso: PR_TITLE="..." node scripts/version-check.mjs <base>')
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })
  const json = (ref, file) => JSON.parse(git('show', `${ref}:${file}`))
  const headPkg = json('HEAD', 'package.json')
  const version = checkVersion({
    title,
    // Sem renames: mover algo para fora de src/ também conta.
    files: git('diff', '--name-only', '--no-renames', '-z', `${base}...HEAD`).split('\0').filter(Boolean),
    basePkg: json(base, 'package.json'),
    headPkg,
  })
  checkLock(version, json('HEAD', 'package-lock.json'))
  console.log(`versão ${version} confere`)
}
