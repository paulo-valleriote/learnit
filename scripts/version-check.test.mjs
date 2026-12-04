import { describe, expect, it } from 'vitest'
import { checkLock, checkVersion, reachesApp } from './version-check.mjs'

const pkg = (version, extra = {}) => ({ version, dependencies: { react: '19' }, devDependencies: { electron: '45', vite: '8' }, ...extra })
const check = (title, base, head, files = ['src/main/index.ts']) =>
  checkVersion({ title, files, basePkg: pkg(base), headPkg: pkg(head) })

describe('checkVersion', () => {
  it('fix e demais tipos sobem o patch; feat sobe o minor e zera o patch', () => {
    expect(check('fix: x', '0.1.3', '0.1.4')).toBe('0.1.4')
    expect(check('refactor(main): x', '0.1.3', '0.1.4')).toBe('0.1.4')
    expect(check('feat: x', '0.1.3', '0.2.0')).toBe('0.2.0')
  })

  it('breaking change sobe o minor em 0.x e o major a partir de 1.0.0', () => {
    expect(check('feat!: x', '0.4.2', '0.5.0')).toBe('0.5.0')
    expect(check('fix(notes)!: x', '1.4.2', '2.0.0')).toBe('2.0.0')
    expect(() => check('feat!: x', '0.4.2', '1.0.0')).toThrow(/0\.5\.0/)
  })

  it('falha sem incremento, com nível errado ou título sem tipo', () => {
    expect(() => check('fix: x', '0.1.0', '0.1.0')).toThrow(/0\.1\.1/)
    expect(() => check('feat: x', '0.1.0', '0.1.1')).toThrow(/0\.2\.0/)
    expect(() => check('arruma x', '0.1.0', '0.1.1')).toThrow(/tipo/)
  })

  it('sem chegar ao app, a versão não muda', () => {
    expect(check('feat: x', '0.1.0', '0.1.0', ['docs/release.md'])).toBe('0.1.0')
    expect(() => check('docs: x', '0.1.0', '0.1.1', ['docs/release.md'])).toThrow(/continuar 0\.1\.0/)
  })

  it('chore(release) permite declarar a 1.0.0, mas não pular nem repetir', () => {
    expect(check('chore(release): 1.0.0', '0.7.2', '1.0.0', ['package.json'])).toBe('1.0.0')
    expect(() => check('chore(release): x', '0.7.2', '2.0.0', ['package.json'])).toThrow()
    expect(() => check('chore(release): x', '0.7.2', '0.7.2', ['package.json'])).toThrow()
  })
})

describe('reachesApp', () => {
  const same = (files) => reachesApp(files, pkg('0.1.0'), pkg('0.1.0'))

  it('src, engine e build contam; testes e o resto não', () => {
    for (const f of ['src/renderer/app.tsx', 'engine/versions.json', 'build/icon.ico']) expect(same([f])).toBe(true)
    expect(same(['src/main/notes.test.ts', 'engine/test/protection.test.mjs', 'scripts/win.sh', 'e2e/a.ts'])).toBe(false)
  })

  it('no package.json contam dependencies, build e electron, não as outras devDependencies', () => {
    const changed = (extra) => reachesApp(['package.json'], pkg('0.1.0'), pkg('0.1.0', extra))
    expect(changed({ dependencies: { react: '20' } })).toBe(true)
    expect(changed({ build: { appId: 'x' } })).toBe(true)
    expect(changed({ devDependencies: { electron: '46', vite: '8' } })).toBe(true)
    expect(changed({ devDependencies: { electron: '45', vite: '9' } })).toBe(false)
  })
})

describe('checkLock', () => {
  it('exige a mesma versão nos dois lugares', () => {
    expect(() => checkLock('0.2.0', { version: '0.2.0', packages: { '': { version: '0.2.0' } } })).not.toThrow()
    expect(() => checkLock('0.2.0', { version: '0.2.0', packages: { '': { version: '0.1.0' } } })).toThrow(/package-lock/)
  })
})
