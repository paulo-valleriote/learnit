import { describe, expect, it, vi } from 'vitest'
import { OrganizeError, type OrganizeCall } from './organize-call'
import { produceSlides } from './slides-run'

const usage = { overage: false }
const call = (value: unknown) => vi.fn(async (): Promise<OrganizeCall> => ({ value, usage, seconds: 1 }))
const svgOk = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="10" height="10"/></svg>'
const svgBad = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><script>x()</script></svg>'
const capa = { tipo: 'capa', titulo: 'Saga', texto: 'Resumo', itens: [], svg: '', fontes: [1] }
const diagrama = (svg: string) => ({ tipo: 'diagrama', titulo: 'Fluxo', texto: '', itens: [], svg, fontes: [1] })
const set = (slides: unknown[]) => ({ idioma: 'pt-BR', recusa: '', slides, avisos: [] })

describe('produceSlides', () => {
  it('desenha capa e tópicos, e aceita o diagrama válido sem repetir', async () => {
    const redo = call({ svg: svgOk })
    const out = await produceSlides({ count: 1, call: call(set([capa, diagrama(svgOk)])), redo })
    expect(out.slides.map((s) => !!s.svg)).toEqual([true, true])
    expect(out.slides[0]!.svg).toContain('Saga')
    expect(redo).not.toHaveBeenCalled()
  })

  it('refaz só o diagrama inválido, com o motivo, e aceita a segunda tentativa', async () => {
    const redo = call({ svg: svgOk })
    const out = await produceSlides({ count: 1, call: call(set([capa, diagrama(svgBad)])), redo })
    expect(redo).toHaveBeenCalledTimes(1)
    expect(out.slides[1]!.svg).toBeDefined()
  })

  it('até 2 repetições por slide; persistindo, o slide fica sem SVG (inválido), o resto segue', async () => {
    const redo = call({ svg: svgBad })
    const out = await produceSlides({ count: 1, call: call(set([capa, diagrama(svgBad), capa])), redo })
    expect(redo).toHaveBeenCalledTimes(2)
    expect(out.slides[1]!.svg).toBeUndefined()
    expect(out.slides[0]!.svg).toBeDefined()
  })

  it('resposta da repetição fora do formato conta como falha', async () => {
    const redo = call({ texto: 'não é svg' })
    const out = await produceSlides({ count: 1, call: call(set([capa, diagrama(svgBad)])), redo })
    expect(redo).toHaveBeenCalledTimes(2)
    expect(out.slides[1]!.svg).toBeUndefined()
  })

  it('limite de uso na repetição para tudo e nada é gravado', async () => {
    const redo = vi.fn(async () => {
      throw new OrganizeError('limit', 'limit')
    })
    await expect(produceSlides({ count: 1, call: call(set([capa, diagrama(svgBad)])), redo })).rejects.toMatchObject({ kind: 'limit' })
  })

  it('recusa total não gera slides', async () => {
    await expect(produceSlides({ count: 1, call: call({ idioma: 'pt-BR', recusa: 'não', slides: [], avisos: [] }), redo: call({}) })).rejects.toMatchObject({
      kind: 'refused',
    })
  })

  it('saída quebrada na primeira chamada é repetida 1 vez', async () => {
    const first = vi.fn<() => Promise<OrganizeCall>>().mockRejectedValueOnce(new OrganizeError('broken', 'broken'))
    first.mockResolvedValueOnce({ value: set([capa]), usage, seconds: 1 })
    const out = await produceSlides({ count: 1, call: first, redo: call({}) })
    expect(first).toHaveBeenCalledTimes(2)
    expect(out.slides).toHaveLength(1)
  })
})
