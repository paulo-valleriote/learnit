import { SAMPLE_RATE } from '../../shared/wav'

/** Quadro de análise: 100 ms. */
export const FRAME_SAMPLES = SAMPLE_RATE / 10
/** RMS acima disto é fala. */
export const SPEECH_LEVEL = 0.01
/**
 * Silêncio que fecha um trecho. Pausa de palavra não corta: com 500 ms a frase ia em pedaços curtos,
 * e o motor transcrevia mal os pedaços (alucinava "Orange.", "uh...", "[silêncio]"). 1,5 s dá margem sobre as pausas de frase.
 */
const CUT_MS = 1500
/** Silêncio que abre parágrafo (spec, seção 6: cerca de 3 s). */
export const PARAGRAPH_MS = 3000
/** Trecho que passa disto é fechado à força, para o motor não receber mais que 20 s. */
const MAX_MS = 20_000
const FRAME_MS = 100

export interface Segment {
  samples: Float32Array
  /** Abre parágrafo antes do trecho. Nunca marcado no primeiro trecho da sessão. */
  paragraph: boolean
}

export function rms(frame: Float32Array): number {
  let sum = 0
  for (const sample of frame) sum += sample * sample
  return Math.sqrt(sum / frame.length)
}

/**
 * Separa o áudio em trechos nas pausas. Só silêncio nunca vira trecho; o áudio fica na memória.
 * Os blocos chegam no tamanho do navegador e são re-cortados em quadros de 100 ms.
 */
export function createSegmenter() {
  let pending = new Float32Array(0)
  let speaking = false
  let buffer: Float32Array[] = []
  let buffered = 0
  let silentFrames = 0
  let paragraph = false
  let emitted = 0
  let level = 0

  const take = (): Segment => {
    const samples = new Float32Array(buffered)
    let at = 0
    for (const part of buffer) {
      samples.set(part, at)
      at += part.length
    }
    const segment = { samples, paragraph: paragraph && emitted > 0 }
    buffer = []
    buffered = 0
    speaking = false
    emitted++
    return segment
  }

  const frame = (samples: Float32Array): Segment[] => {
    level = rms(samples)
    const out: Segment[] = []
    if (level >= SPEECH_LEVEL) {
      if (!speaking) {
        speaking = true
        paragraph = silentFrames * FRAME_MS >= PARAGRAPH_MS
      }
      silentFrames = 0
      buffer.push(samples)
      buffered += samples.length
      if (buffered >= (MAX_MS / FRAME_MS) * FRAME_SAMPLES) out.push(take())
      return out
    }
    silentFrames++
    if (speaking) {
      buffer.push(samples)
      buffered += samples.length
      if (silentFrames * FRAME_MS >= CUT_MS) out.push(take())
    }
    return out
  }

  return {
    /** Recebe um bloco de áudio mono de 16 kHz; devolve os trechos prontos e o nível do último quadro. */
    push(block: Float32Array): { segments: Segment[]; level: number } {
      const joined = new Float32Array(pending.length + block.length)
      joined.set(pending)
      joined.set(block, pending.length)
      const segments: Segment[] = []
      let at = 0
      for (; at + FRAME_SAMPLES <= joined.length; at += FRAME_SAMPLES) {
        segments.push(...frame(joined.subarray(at, at + FRAME_SAMPLES)))
      }
      pending = joined.slice(at)
      return { segments, level }
    },
    /** Fim da gravação: fecha o trecho em curso, se houver. */
    flush(): { segments: Segment[] } {
      const segments: Segment[] = []
      if (speaking && buffered > 0) segments.push(take())
      pending = new Float32Array(0)
      return { segments }
    },
    /** Milissegundos desde a última fala. */
    silenceMs(): number {
      return silentFrames * FRAME_MS
    },
  }
}
