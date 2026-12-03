import { describe, expect, it, vi } from 'vitest'
import { organizeChecked } from './organize-run'
import { OrganizeError, type OrganizeCall } from './organize-call'

const good = { idioma: 'pt-BR', recusa: '', secoes: [{ titulo: 'T', markdown: 'corpo', fontes: [1] }], avisos: [] }
const ok = (value: unknown): OrganizeCall => ({ value, usage: { overage: false }, seconds: 1 })

// Resposta quebrada ou fora do schema repete 1 vez; o que é limite, parada ou recusa não repete (spec, seção 7).
describe('organizeChecked', () => {
  it('resposta sem saída estruturada repete uma vez e então vale', async () => {
    const call = vi
      .fn()
      .mockRejectedValueOnce(new OrganizeError('broken', 'x'))
      .mockResolvedValueOnce(ok(good))
    const out = await organizeChecked({ count: 1, call })
    expect(call).toHaveBeenCalledTimes(2)
    expect(out.result.idioma).toBe('pt-BR')
  })

  it('fora do schema repete uma vez', async () => {
    const call = vi.fn().mockResolvedValueOnce(ok({ ...good, secoes: [] })).mockResolvedValueOnce(ok(good))
    await organizeChecked({ count: 1, call })
    expect(call).toHaveBeenCalledTimes(2)
  })

  it('falhando de novo: erro, sem gravar', async () => {
    const call = vi.fn().mockResolvedValue(ok({ ...good, secoes: [] }))
    await expect(organizeChecked({ count: 1, call })).rejects.toMatchObject({ kind: 'broken' })
    expect(call).toHaveBeenCalledTimes(2)
  })

  it('limite de uso não repete', async () => {
    const call = vi.fn().mockRejectedValue(new OrganizeError('limit', 'limit', 1))
    await expect(organizeChecked({ count: 1, call })).rejects.toMatchObject({ kind: 'limit' })
    expect(call).toHaveBeenCalledTimes(1)
  })

  it('parada não repete', async () => {
    const call = vi.fn().mockRejectedValue(new OrganizeError('stopped', 'Cancelled. Nothing was saved.'))
    await expect(organizeChecked({ count: 1, call })).rejects.toMatchObject({ kind: 'stopped' })
    expect(call).toHaveBeenCalledTimes(1)
  })

  it('erro comum do claude não repete por cima dele', async () => {
    const call = vi.fn().mockRejectedValue(new OrganizeError('failed', 'x'))
    await expect(organizeChecked({ count: 1, call })).rejects.toMatchObject({ kind: 'failed' })
    expect(call).toHaveBeenCalledTimes(1)
  })

  it('recusa total vira erro de recusa, com o motivo, sem repetir', async () => {
    const call = vi.fn().mockResolvedValue(ok({ ...good, secoes: [], recusa: 'instruções operacionais' }))
    await expect(organizeChecked({ count: 1, call })).rejects.toMatchObject({
      kind: 'refused',
      message: 'Not organized: instruções operacionais',
    })
    expect(call).toHaveBeenCalledTimes(1)
  })
})
