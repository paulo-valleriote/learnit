import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { loadSettings, saveSettings } from './settings'

describe('configurações em disco', () => {
  let dir: string
  let file: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'learnit-'))
    file = join(dir, 'user data', 'settings.json')
  })

  it('começa nos padrões, com o tema seguindo o sistema', () => {
    expect(loadSettings(file)).toEqual({ theme: 'system' })
  })

  it('guarda o ganho do microfone', () => {
    saveSettings(file, { theme: 'system', micGain: 12 })
    expect(loadSettings(file)).toEqual({ theme: 'system', micGain: 12 })
  })

  it('guarda o aviso de privacidade confirmado de Organizar', () => {
    saveSettings(file, { theme: 'system', organizeConsent: true })
    expect(loadSettings(file)).toEqual({ theme: 'system', organizeConsent: true })
  })

  it('guarda a escolha do aviso de versão nova e a última consulta', () => {
    saveSettings(file, { theme: 'system', checkUpdates: false, updateCheck: { at: 1000, latest: '0.2.0' } })
    expect(loadSettings(file)).toEqual({ theme: 'system', checkUpdates: false, updateCheck: { at: 1000, latest: '0.2.0' } })
  })

  it('devolve o que foi salvo', () => {
    const settings = { theme: 'dark' as const, folder: 'C:\\Notas', window: { bounds: { x: 1, y: 2, width: 900, height: 700 }, maximized: true } }
    saveSettings(file, settings)
    expect(loadSettings(file)).toEqual(settings)
    expect(readdirSync(join(dir, 'user data'))).toEqual(['settings.json'])
  })

  it.each(['{ quebrado', 'null', '{"theme":"azul"}', '{"theme":"dark","folder":1}', '{"theme":"dark","micGain":99}', '{"theme":"dark","organizeConsent":"sim"}', '{"theme":"dark","window":{"bounds":{"x":"1"}}}', '{"theme":"dark","checkUpdates":"sim"}', '{"theme":"dark","updateCheck":{"at":"ontem"}}', '{"theme":"dark","updateCheck":{"at":1,"latest":"<b>"}}'])(
    'guarda o arquivo corrompido com outro nome e volta aos padrões: %s',
    (content) => {
      saveSettings(file, { theme: 'light' })
      writeFileSync(file, content)
      expect(loadSettings(file)).toEqual({ theme: 'system' })
      const [kept, ...others] = readdirSync(join(dir, 'user data'))
      expect(others).toEqual([])
      expect(kept).toMatch(/^settings\.json\.corrupt-/)
      expect(readFileSync(join(dir, 'user data', kept!), 'utf8')).toBe(content)
    },
  )
})
