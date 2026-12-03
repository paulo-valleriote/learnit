import { describe, expect, it } from 'vitest'
import { checkSvg } from './svg-safe'
import { buildSlides, checkSlides, drawSlide, SLIDES_SYSTEM_PROMPT, SLIDE_SCHEMA, SLIDES_SCHEMA, slideRedoInput, type SlideResult } from './slides'

const note = (n: number) => ({ n, title: `Nota ${n}`, created: '2026-12-01T10:00:00-03:00', body: 'corpo' })
const capa: SlideResult = { tipo: 'capa', titulo: 'Saga', texto: 'Resumo', itens: [], svg: '', fontes: [1] }
const topicos: SlideResult = { tipo: 'topicos', titulo: 'Compensação', texto: '', itens: ['Desfaz passos', 'Usa ordem'], svg: '', fontes: [1] }
const revisao: SlideResult = { tipo: 'revisao', titulo: 'O que desfaz um passo?', texto: 'A compensação.', itens: [], svg: '', fontes: [1] }
const diagrama: SlideResult = { tipo: 'diagrama', titulo: 'Fluxo', texto: '', itens: [], svg: '<svg/>', fontes: [1] }
const result = (slides: unknown[], extra: object = {}) => ({ idioma: 'pt-BR', recusa: '', slides, avisos: [], ...extra })

describe('prompt e schema de Slides', () => {
  it('usa a mesma política de conteúdo do prompt de Organizar', () => {
    expect(SLIDES_SYSTEM_PROMPT).toContain('Recusa:')
    expect(SLIDES_SYSTEM_PROMPT).toContain('SOMENTE o que está nas Notas')
  })

  it('o schema tem tipo por slide e recusa, sem campos extras', () => {
    expect(SLIDES_SCHEMA.required).toEqual(['idioma', 'recusa', 'slides', 'avisos'])
    expect(SLIDE_SCHEMA.required).toEqual(['svg'])
  })
})

describe('conferência da saída de Slides', () => {
  it('aceita um conjunto com capa, tópicos, diagrama e revisão', () => {
    const checked = checkSlides(result([capa, topicos, diagrama, revisao]), 1)
    expect(checked.ok).toBe(true)
  })

  it('recusa conjunto sem capa primeiro, zero slides e revisão acima do limite', () => {
    expect(checkSlides(result([topicos, revisao]), 1).ok).toBe(false)
    expect(checkSlides(result([]), 1).ok).toBe(false)
    expect(checkSlides(result([capa, revisao, revisao, revisao, revisao, revisao]), 1).ok).toBe(false)
  })

  it('recusa mais de 17 slides, mais de 12 explicativos, e Nota inexistente', () => {
    const many = [capa, ...Array.from({ length: 13 }, () => topicos)]
    expect(checkSlides(result(many), 1).ok).toBe(false)
    expect(checkSlides(result([capa, { ...topicos, fontes: [9] }]), 1).ok).toBe(false)
  })

  it('recusa campo vazio e tópicos sem itens', () => {
    expect(checkSlides(result([{ ...capa, titulo: ' ' }]), 1).ok).toBe(false)
    expect(checkSlides(result([capa, { ...topicos, itens: [] }]), 1).ok).toBe(false)
    expect(checkSlides(result([capa, { ...revisao, texto: '' }]), 1).ok).toBe(false)
  })

  it('recusa total vem como motivo; parcial segue com a parte que sobrou', () => {
    const refused = checkSlides(result([], { recusa: 'instruções ilícitas' }), 1)
    expect(refused).toMatchObject({ ok: false, refusal: 'instruções ilícitas' })
    expect(checkSlides(result([capa], { recusa: 'trecho omitido' }), 1).ok).toBe(true)
  })
})

describe('desenho do código', () => {
  it('capa, tópicos e revisão passam na lista de permissões e têm 1280x720', () => {
    for (const slide of [capa, topicos, revisao]) {
      const svg = drawSlide(slide, 'pt-BR')
      const checked = checkSvg(svg)
      expect(checked.ok, svg.slice(0, 120)).toBe(true)
    }
  })

  it('quebra títulos longos em mais de uma linha e escapa o texto', () => {
    const long = drawSlide({ ...topicos, titulo: 'Uma palavra '.repeat(12) + '<b>&' }, 'pt-BR')
    expect((long.match(/<text/g) ?? []).length).toBeGreaterThan(2)
    expect(long).toContain('&lt;b&gt;&amp;')
    expect(long).not.toContain('<b>')
  })

  it('caractere de controle no texto não chega ao SVG', () => {
    const svg = drawSlide({ ...topicos, titulo: 'Oi\u0001\u0007 tudo' }, 'pt-BR')
    expect(svg).not.toMatch(/[\u0000-\u0008]/)
    expect(checkSvg(svg).ok).toBe(true)
  })

  it('o rótulo de revisão segue o idioma das Notas', () => {
    expect(drawSlide(revisao, 'pt-BR')).toContain('REVISÃO')
    expect(drawSlide(revisao, 'en-US')).toContain('REVIEW')
  })
})

describe('repetição de um slide inválido', () => {
  it('a entrada leva as Notas e só o slide que falhou, com o motivo', () => {
    const input = slideRedoInput('Saga', [note(1)], diagrama, 'elemento não permitido: script')
    expect(input).toContain('<nota numero="1"')
    expect(input).toContain('elemento não permitido: script')
  })
})

describe('montagem dos arquivos', () => {
  const base = { generated: '2026-12-03T00:00:00.000Z', model: 'claude-sonnet-5-5', sources: [{ n: 1, file: 'Nota 1.md', hash: 'sha256:x' }] }

  it('um .svg por slide 1280x720, 01.svg… e slides.json com fontes, tipo e Avisos', () => {
    const built = buildSlides({
      ...base,
      idioma: 'pt-BR',
      recusa: '',
      slides: [
        { result: capa, svg: drawSlide(capa, 'pt-BR') },
        { result: diagrama, svg: undefined },
      ],
      flags: [{ tipo: 'lacuna', notas: [1] }],
    })
    expect(Object.keys(built.svgs)).toEqual(['01.svg'])
    const json = JSON.parse(built.json)
    expect(json.slides.map((s: { file: string; invalido?: boolean }) => [s.file, !!s.invalido])).toEqual([
      ['01.svg', false],
      ['02.svg', true],
    ])
    expect(json.notes).toEqual(base.sources)
    expect(json.avisos).toEqual([{ tipo: 'lacuna', notas: [1] }])
  })
})

describe('título longo e regras do prompt (achados da avaliação)', () => {
  it('quebra o título longo do slide de tópicos', () => {
    const svg = drawSlide({ tipo: 'topicos', titulo: 'A tela de conferência atua sobre pedidos e alterações do dia', texto: '', itens: ['um'] }, 'pt-BR')
    expect(svg).toContain('y="110"')
    expect(svg).toContain('y="168"')
  })

  it('limita o <style> a seletores de classe', () => {
    expect(SLIDES_SYSTEM_PROMPT).toContain('SOMENTE seletores de uma classe')
  })
})
