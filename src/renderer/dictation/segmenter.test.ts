import { describe, expect, it } from 'vitest'
import { createSegmenter, FRAME_SAMPLES } from './segmenter'

// 100 ms por quadro a 16 kHz.
const tone = (ms: number, level = 0.3) => new Float32Array((ms / 100) * FRAME_SAMPLES).fill(level)
const silence = (ms: number) => tone(ms, 0)

function feed(segmenter: ReturnType<typeof createSegmenter>, ...blocks: Float32Array[]) {
  const out: { length: number; paragraph: boolean }[] = []
  for (const block of blocks) {
    for (const segment of segmenter.push(block).segments) {
      out.push({ length: segment.samples.length, paragraph: segment.paragraph })
    }
  }
  return out
}

describe('createSegmenter', () => {
  it('corta na pausa de um segundo e meio e marca parágrafo depois de cerca de 3 s', () => {
    const segmenter = createSegmenter()
    const out = feed(
      segmenter,
      tone(1000),
      silence(1500), // corta aqui, sem parágrafo
      tone(1000),
      silence(3500), // parágrafo
      tone(1000),
    )
    expect(out.map((s) => s.paragraph)).toEqual([false, false])
    const last = segmenter.flush()
    expect(last.segments).toHaveLength(1)
    expect(last.segments[0]!.paragraph).toBe(true)
  })

  it('pausa de meio segundo entre palavras não corta nem abre parágrafo', () => {
    // Regressão: com corte de 0,5 s, a frase ia em pedaços de 1 a 2 s e o motor alucinava nos pedaços curtos.
    const segmenter = createSegmenter()
    const out = feed(segmenter, tone(1000), silence(500), tone(1000), silence(500), tone(500))
    expect(out).toEqual([])
    expect(segmenter.flush().segments.map((s) => s.paragraph)).toEqual([false])
  })

  it('pausa de 1,2 s no meio da frase não corta', () => {
    const segmenter = createSegmenter()
    const out = feed(segmenter, tone(1000), silence(1200), tone(1000), silence(1200), tone(1000))
    expect(out).toEqual([])
    expect(segmenter.flush().segments.map((s) => s.samples.length)).toEqual([(10 + 12 + 10 + 12 + 10) * FRAME_SAMPLES])
  })

  it('só silêncio nunca vira trecho', () => {
    const segmenter = createSegmenter()
    expect(feed(segmenter, silence(10_000))).toEqual([])
    expect(segmenter.flush().segments).toEqual([])
  })

  it('o nível do último quadro vai junto, para o medidor', () => {
    const segmenter = createSegmenter()
    expect(segmenter.push(tone(100, 0.5)).level).toBeCloseTo(0.5, 5)
    expect(segmenter.push(silence(100)).level).toBe(0)
  })

  it('aceita blocos de qualquer tamanho e corta no mesmo ponto', () => {
    const segmenter = createSegmenter()
    const whole = [tone(1000), silence(1500)].map((b) => b)
    const pieces: Float32Array[] = []
    for (const block of whole) for (let i = 0; i < block.length; i += 777) pieces.push(block.subarray(i, i + 777))
    expect(feed(segmenter, ...pieces)).toEqual([{ length: 10 * FRAME_SAMPLES + 15 * FRAME_SAMPLES, paragraph: false }])
  })

  it('conta silêncio entre trechos para o aviso de três minutos', () => {
    const segmenter = createSegmenter()
    segmenter.push(tone(1000))
    segmenter.push(silence(2000))
    expect(segmenter.silenceMs()).toBe(2000)
    segmenter.push(tone(100))
    expect(segmenter.silenceMs()).toBe(0)
  })
})
