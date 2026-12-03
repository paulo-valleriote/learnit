import { describe, expect, it, vi } from 'vitest'
import type { SlideInfo, SlidesDoc } from '../shared/slides'
import { exportSlidesPdf, pdfHtml, pdfWindowPrefs, slidePages } from './slides-pdf'

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="10" height="10"/></svg>'

const slide = (extra: Partial<SlideInfo>): SlideInfo => ({
  file: '01.svg',
  tipo: 'topicos',
  titulo: 'Título',
  texto: '',
  revisao: false,
  fontes: [1],
  svg: SVG,
  ...extra,
})

const doc = (slides: SlideInfo[], idioma = 'pt-BR'): SlidesDoc => ({ sources: [], flags: [], slides, idioma })

describe('slidePages', () => {
  it('uma página por slide válido, na ordem', () => {
    const pages = slidePages(doc([slide({ svg: 'A' }), slide({ svg: 'B', file: '02.svg' })]))
    expect(pages).toEqual({ pages: ['A', 'B'], skipped: 0 })
  })

  it('pula "Invalid slide" e conta os pulados', () => {
    const out = slidePages(doc([slide({ svg: 'A' }), slide({ file: '02.svg', svg: undefined, invalid: true }), slide({ file: '03.svg', svg: 'C' })]))
    expect(out).toEqual({ pages: ['A', 'C'], skipped: 1 })
  })

  it('revisão vira duas páginas: pergunta sem resposta, depois o slide com resposta', () => {
    const review = slide({ tipo: 'revisao', revisao: true, titulo: 'O que desfaz?', texto: 'A compensação.', svg: 'FULL' })
    const out = slidePages(doc([review]))
    expect(out.pages).toHaveLength(2)
    expect(out.pages[1]).toBe('FULL')
    expect(out.pages[0]).toContain('O que desfaz?')
    expect(out.pages[0]).not.toContain('A compensação.')
  })

  it('a pergunta sem resposta usa o idioma do conjunto (rótulo REVISÃO)', () => {
    const review = slide({ tipo: 'revisao', revisao: true, titulo: 'Pergunta', texto: 'Resposta', svg: 'FULL' })
    expect(slidePages(doc([review], 'pt-BR')).pages[0]).toContain('REVISÃO')
    expect(slidePages(doc([review], 'en-US')).pages[0]).toContain('REVIEW')
  })

  it('conjunto sem slides válidos devolve nenhuma página', () => {
    expect(slidePages(doc([slide({ svg: undefined, invalid: true })]))).toEqual({ pages: [], skipped: 1 })
  })
})

describe('pdfHtml', () => {
  const html = pdfHtml(['<svg xmlns="http://www.w3.org/2000/svg"/>', 'B'])

  it('uma imagem por página, SVG só como data URL, nunca inline', () => {
    expect(html.match(/<img /g)).toHaveLength(2)
    expect(html).toContain('src="data:image/svg+xml;charset=utf-8,')
    expect(html).not.toMatch(/<svg[\s>]/)
  })

  it('sem script, e com CSP própria que não libera nada além de imagens data:', () => {
    expect(html).not.toContain('<script')
    expect(html).toContain("default-src 'none'")
    expect(html).toContain('img-src data:')
  })

  it('tamanho da página no CSS, 1280×720, e quebra depois de cada uma', () => {
    expect(html).toContain('size: 1280px 720px')
    expect(html).toContain('break-after: page')
  })
})

describe('exportSlidesPdf', () => {
  const pdf = Buffer.from('%PDF-1.4 teste')

  function deps(overrides: Partial<Parameters<typeof exportSlidesPdf>[1]> = {}) {
    return {
      choose: vi.fn(async () => '/tmp/destino/Saga.pdf' as string | undefined),
      render: vi.fn(async () => pdf),
      tempDir: vi.fn(async () => '/tmp/learnit-pdf-x'),
      write: vi.fn(async () => {}),
      remove: vi.fn(async () => {}),
      ...overrides,
    }
  }

  it('cancelado no diálogo: nada é montado nem gravado', async () => {
    const d = deps({ choose: vi.fn(async () => undefined) })
    expect(await exportSlidesPdf(['A'], d)).toEqual({ canceled: true })
    expect(d.tempDir).not.toHaveBeenCalled()
    expect(d.render).not.toHaveBeenCalled()
    expect(d.write).not.toHaveBeenCalled()
  })

  it('grava o PDF no caminho escolhido e apaga a pasta temporária', async () => {
    const d = deps()
    expect(await exportSlidesPdf(['A'], d)).toEqual({ saved: '/tmp/destino/Saga.pdf' })
    expect(d.write).toHaveBeenCalledWith('/tmp/destino/Saga.pdf', pdf)
    expect(d.remove).toHaveBeenCalledWith('/tmp/learnit-pdf-x')
  })

  it('falha ao renderizar: o erro sobe, o destino não é gravado e a pasta temporária é apagada', async () => {
    const d = deps({ render: vi.fn(async () => { throw new Error('impressão falhou') }) })
    await expect(exportSlidesPdf(['A'], d)).rejects.toThrow('impressão falhou')
    expect(d.write).not.toHaveBeenCalledWith('/tmp/destino/Saga.pdf', expect.anything())
    expect(d.remove).toHaveBeenCalledWith('/tmp/learnit-pdf-x')
  })

  it('falha ao gravar também apaga a pasta temporária', async () => {
    const d = deps({ write: vi.fn(async () => { throw new Error('disco cheio') }) })
    await expect(exportSlidesPdf(['A'], d)).rejects.toThrow('disco cheio')
    expect(d.remove).toHaveBeenCalledWith('/tmp/learnit-pdf-x')
  })

  it('o HTML que a janela abre é o da lista de páginas, num arquivo da pasta temporária', async () => {
    const d = deps()
    await exportSlidesPdf(['A'], d)
    const [htmlFile] = vi.mocked(d.render).mock.calls[0]!
    expect(htmlFile).toBe('/tmp/learnit-pdf-x/slides.html')
  })
})

describe('pdfWindowPrefs', () => {
  const prefs = pdfWindowPrefs('pdf-abc')

  it('isolada e sem Node: sandbox, contextIsolation, sem JavaScript, sem webview', () => {
    expect(prefs).toMatchObject({
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: false,
      webviewTag: false,
      partition: 'pdf-abc',
    })
  })

  it('partition efêmero: sem o prefixo "persist:", que guardaria dados em disco', () => {
    expect(prefs.partition.startsWith('persist:')).toBe(false)
  })

  it('sem preload', () => {
    expect(prefs).not.toHaveProperty('preload')
  })
})
