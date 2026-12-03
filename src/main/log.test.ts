import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { allowed, createLog, errorCode } from './log'

describe('campos do log (spec, seção 11)', () => {
  it('guarda só os campos permitidos', () => {
    expect(
      allowed({ event: 'app-start', app: '0.1.0', electron: '45.6.0', title: 'Padrão', path: 'C:\\Users\\Paulo', exitCode: 1 }),
    ).toEqual({ event: 'app-start', app: '0.1.0', electron: '45.6.0', exitCode: 1 })
  })

  it.each([
    ['texto com espaço', 'Compensa em vez de travar'],
    ['caminho do Windows', 'C:\\Users\\Paulo\\Documents'],
    ['caminho do POSIX', '/home/pmv/notas'],
    ['acentos', 'Padrão'],
    ['mais de 64 caracteres', 'x'.repeat(65)],
  ])('descarta valor que pode ser conteúdo ou caminho: %s', (_, value) => {
    expect(allowed({ code: value })).toEqual({})
  })

  it('descarta número que não é finito', () => {
    expect(allowed({ exitCode: Number.NaN })).toEqual({})
  })
})

describe('código do erro', () => {
  it('usa o código do sistema e nunca a mensagem', () => {
    expect(errorCode(Object.assign(new Error('C:\\Users\\Paulo'), { code: 'EPERM' }))).toBe('EPERM')
    expect(errorCode(new TypeError('x'))).toBe('TypeError')
    expect(errorCode('texto')).toBeUndefined()
  })
})

describe('arquivo de log', () => {
  let dir: string
  beforeEach(() => {
    dir = join(mkdtempSync(join(tmpdir(), 'learnit-log-')), 'logs')
  })

  it('escreve uma linha JSON com horário e sem campos fora da lista', () => {
    const log = createLog({ dir })
    log.write('render-gone', { reason: 'crashed', exitCode: 139, subject: 'Saga', body: 'texto da Nota' })
    const [line] = readFileSync(log.file, 'utf8').trim().split('\n')
    const entry = JSON.parse(line!)
    expect(entry).toEqual({ at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/), event: 'render-gone', reason: 'crashed', exitCode: 139 })
    expect(line).not.toContain('Saga')
    expect(line).not.toContain('texto da Nota')
  })

  it('gira o arquivo e mantém só os mais recentes', () => {
    const log = createLog({ dir, maxBytes: 300, keep: 2 })
    for (let i = 0; i < 30; i++) log.write('ipc-failed', { code: 'ENOENT', exitCode: i })
    expect(readdirSync(dir).sort()).toEqual(['learnit.1.log', 'learnit.2.log', 'learnit.log'])
    for (const name of readdirSync(dir)) expect(statSync(join(dir, name)).size).toBeLessThanOrEqual(300)
  })

  it('não derruba o app quando a pasta não pode ser escrita', () => {
    const blocked = join(tmpdir(), `learnit-log-${Date.now()}`)
    writeFileSync(blocked, '')
    expect(() => createLog({ dir: join(blocked, 'x') }).write('app-start')).not.toThrow()
  })
})
