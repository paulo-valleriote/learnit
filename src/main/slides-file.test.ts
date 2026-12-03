import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { commitGenerated, sweepStaged } from './generated-file'
import { buildSlides, drawSlide } from './slides'
import { readSlides, SLIDES_ENTRY, SLIDES_FOLDER, SLIDES_JSON, slidesFromJson, stageSlides } from './slides-file'
import type { SlideResult } from './slides'

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'learnit-slides-'))
  mkdirSync(join(root, 'Saga'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const folder = () => join(root, 'Saga', '_generated', SLIDES_FOLDER)
const noTrash = vi.fn(async () => {})
const capa: SlideResult = { tipo: 'capa', titulo: 'Saga', texto: 'Resumo', itens: [], svg: '', fontes: [1] }
const topicos: SlideResult = { tipo: 'topicos', titulo: 'Compensação', texto: '', itens: ['Desfaz'], svg: '', fontes: [1] }
const note = { n: 1, file: 'Nota.md', hash: 'sha256:x' }

function built(extra: { diagrama?: string } = {}) {
  const diagram = extra.diagrama
  return buildSlides({
    generated: '2026-12-03T00:00:00.000Z',
    model: 'claude-sonnet-5-5',
    sources: [note],
    idioma: 'pt-BR',
    recusa: '',
    slides: [
      { result: capa, svg: drawSlide(capa, 'pt-BR') },
      { result: topicos, svg: drawSlide(topicos, 'pt-BR') },
      ...(diagram === undefined ? [] : [{ result: { tipo: 'diagrama' as const, titulo: 'Fluxo', texto: '', itens: [], svg: '', fontes: [1] }, svg: diagram }]),
    ],
    flags: [{ tipo: 'lacuna' as const, notas: [1] }],
  })
}

const commit = async (staged: string) => commitGenerated(root, 'Saga', staged, SLIDES_FOLDER, noTrash)

describe('Slides no disco', () => {
  it('não existem antes da primeira geração', () => {
    expect(readSlides(root, 'Saga')).toBeUndefined()
  })

  it('monta a pasta, troca e lê de volta com os SVG canônicos', async () => {
    const staged = stageSlides(root, 'Saga', built())
    await commit(staged)
    expect(readdirSync(folder()).sort()).toEqual(['01.svg', '02.svg', SLIDES_JSON])
    const doc = readSlides(root, 'Saga')!
    expect(doc.broken).toBeUndefined()
    expect(doc.slides.map((s) => [s.file, s.tipo, !!s.svg])).toEqual([
      ['01.svg', 'capa', true],
      ['02.svg', 'topicos', true],
    ])
    expect(doc.flags).toEqual([{ tipo: 'lacuna', notas: [1] }])
  })

  it('SVG editado por fora com script vira "Invalid slide", sem derrubar o conjunto', async () => {
    await commit(stageSlides(root, 'Saga', built()))
    writeFileSync(join(folder(), '02.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><script>x()</script></svg>')
    const doc = readSlides(root, 'Saga')!
    expect(doc.slides[0]!.svg).toBeDefined()
    expect(doc.slides[1]).toMatchObject({ invalid: true })
    expect(doc.slides[1]!.svg).toBeUndefined()
  })

  it('SVG que sumiu é "Invalid slide" na posição', async () => {
    await commit(stageSlides(root, 'Saga', built()))
    rmSync(join(folder(), '01.svg'))
    expect(readSlides(root, 'Saga')!.slides[0]).toMatchObject({ invalid: true })
  })

  it('lê o texto de cada slide e o idioma do conjunto (a página de pergunta da revisão sai daí)', () => {
    const json = JSON.stringify({
      idioma: 'pt-BR',
      notes: [note],
      slides: [{ file: '01.svg', tipo: 'revisao', titulo: 'Pergunta?', texto: 'Resposta.', revisao: true, fontes: [1] }],
      avisos: [],
    })
    const doc = slidesFromJson(json, () => checkedSvg())
    expect(doc.idioma).toBe('pt-BR')
    expect(doc.slides[0]).toMatchObject({ texto: 'Resposta.' })
  })

  it('slide marcado como inválido pelo JSON não é lido', () => {
    const json = JSON.stringify({ notes: [note], slides: [{ file: '01.svg', tipo: 'diagrama', titulo: 'x', revisao: false, fontes: [1], invalido: true }], avisos: [] })
    const doc = slidesFromJson(json, () => '<svg/>')
    expect(doc.slides[0]).toMatchObject({ invalid: true })
  })

  it('sem slides.json, ou com JSON fora da forma, é ilegível (Generate again)', () => {
    expect(slidesFromJson('{ nao é json', () => undefined).broken).toBe(true)
    expect(slidesFromJson(JSON.stringify({ notes: 'x', slides: [], avisos: [] }), () => undefined).broken).toBe(true)
    expect(slidesFromJson(JSON.stringify({ notes: [note], slides: [{ file: '../x.svg', tipo: 'capa', titulo: 'x', revisao: false, fontes: [] }], avisos: [] }), () => undefined).broken).toBe(true)
    mkdirSync(folder(), { recursive: true })
    expect(readSlides(root, 'Saga')?.broken).toBe(true)
  })

  it('slides.json com nome de arquivo fora da regra não está completo', async () => {
    const staged = stageSlides(root, 'Saga', built())
    const json = join(root, 'Saga', '_generated', staged, SLIDES_FOLDER, SLIDES_JSON)
    writeFileSync(json, readFileSync(json, 'utf8').replace('"01.svg"', '"..\\01.svg"'))
    expect(SLIDES_ENTRY.complete(join(root, 'Saga', '_generated', staged, SLIDES_FOLDER))).toBe(false)
  })

  it('SVG editado depois de lido é conferido de novo (sem confiar no que já foi lido)', async () => {
    await commit(stageSlides(root, 'Saga', built()))
    expect(readSlides(root, 'Saga')!.slides[0]!.svg).toBeDefined()
    writeFileSync(join(folder(), '01.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><script/></svg>')
    expect(readSlides(root, 'Saga')!.slides[0]).toMatchObject({ invalid: true })
  })

  it('um SVG enorme na leitura é recusado sem ser lido', async () => {
    await commit(stageSlides(root, 'Saga', built()))
    writeFileSync(join(folder(), '01.svg'), 'x'.repeat(400 * 1024))
    expect(readSlides(root, 'Saga')!.slides[0]).toMatchObject({ invalid: true })
  })

  it('link no lugar de um SVG não é seguido', async () => {
    await commit(stageSlides(root, 'Saga', built()))
    const outside = join(root, 'fora.svg')
    writeFileSync(outside, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"/>')
    rmSync(join(folder(), '01.svg'))
    try {
      symlinkSync(outside, join(folder(), '01.svg'))
    } catch {
      return // sem permissão para criar link neste sistema
    }
    expect(readSlides(root, 'Saga')!.slides[0]).toMatchObject({ invalid: true })
  })

  it('troca pela montada, com a anterior na Lixeira', async () => {
    await commit(stageSlides(root, 'Saga', built()))
    const lixeira = join(root, 'Lixeira')
    const trashTo = async (path: string) => {
      mkdirSync(lixeira, { recursive: true })
      renameSync(path, join(lixeira, `${Date.now()}-${Math.random()}`))
    }
    await commitGenerated(root, 'Saga', stageSlides(root, 'Saga', built({ diagrama: checkedSvg() })), SLIDES_FOLDER, trashTo)
    expect(readSlides(root, 'Saga')!.slides).toHaveLength(3)
    expect(readdirSync(lixeira)).toHaveLength(1)
  })

  it('sem Lixeira, a anterior fica e a montada guardada vale depois', async () => {
    await commit(stageSlides(root, 'Saga', built()))
    const broken = vi.fn(async () => {
      throw new Error('sem lixeira')
    })
    const staged = stageSlides(root, 'Saga', built({ diagrama: checkedSvg() }))
    await expect(commitGenerated(root, 'Saga', staged, SLIDES_FOLDER, broken)).rejects.toThrow('Recycle Bin')
    expect(readSlides(root, 'Saga')!.slides).toHaveLength(2)
    expect(existsSync(join(root, 'Saga', '_generated', staged, SLIDES_FOLDER, SLIDES_JSON))).toBe(true)
  })

  it('na abertura, sobra completa sem o conjunto vira o conjunto; sobra cortada não', async () => {
    const complete = stageSlides(root, 'Saga', built())
    const cut = stageSlides(root, 'Saga', built())
    rmSync(join(root, 'Saga', '_generated', cut, SLIDES_FOLDER, '01.svg'))
    sweepStaged(root, [SLIDES_ENTRY])
    expect(readSlides(root, 'Saga')?.slides).toHaveLength(2)
    expect(readdirSync(join(root, 'Saga', '_generated'))).toEqual([SLIDES_FOLDER])
    void complete
  })
})

// SVG de diagrama mínimo e válido.
function checkedSvg() {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="10" height="10"/></svg>'
}
