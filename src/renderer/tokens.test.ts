import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TITLE_BAR } from '../shared/title-bar'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// A tabela da spec (seção 5) é a fonte: | `token` | uso | `claro` | `escuro` |
const spec = new Map<string, { light: string; dark: string }>()
for (const row of read('../../docs/spec/v1.md').split('\n')) {
  const [, names, , light, dark] = row.split('|').map((cell) => cell.trim())
  if (!names?.startsWith('`') || !dark?.startsWith('`')) continue
  const values = (cell: string) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]!)
  values(names).forEach((name, i) => spec.set(name, { light: values(light!)[i]!, dark: values(dark)[i]! }))
}

const [lightCss, darkCss] = read('./tokens.css').split('@media (prefers-color-scheme: dark)')
const declared = (css: string) => Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#\w{6});/g)].map((m) => [m[1], m[2]]))

describe('tokens de cor (spec, seção 5)', () => {
  it('declara todos os tokens da spec nos dois temas', () => {
    expect(spec.size).toBe(24)
    expect(declared(lightCss!)).toEqual(Object.fromEntries([...spec].map(([name, v]) => [name, v.light])))
    expect(declared(darkCss!)).toEqual(Object.fromEntries([...spec].map(([name, v]) => [name, v.dark])))
  })

  it('pinta a barra de título com `base` e `tinta`', () => {
    for (const theme of ['light', 'dark'] as const) {
      expect(TITLE_BAR[theme]).toMatchObject({
        color: spec.get('base')![theme],
        symbolColor: spec.get('tinta')![theme],
      })
    }
  })
})
