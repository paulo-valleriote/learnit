import { describe, expect, it } from 'vitest'
import { wavFromSamples } from './wav'

describe('wavFromSamples', () => {
  it('monta um WAV PCM 16 kHz, mono, 16 bits', () => {
    const wav = wavFromSamples(new Float32Array([0, 1, -1, 0.5]))
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
    const text = (at: number, length: number) => String.fromCharCode(...wav.subarray(at, at + length))

    expect(text(0, 4)).toBe('RIFF')
    expect(text(8, 4)).toBe('WAVE')
    expect(view.getUint16(20, true)).toBe(1) // PCM
    expect(view.getUint16(22, true)).toBe(1) // mono
    expect(view.getUint32(24, true)).toBe(16000)
    expect(view.getUint16(34, true)).toBe(16)
    expect(text(36, 4)).toBe('data')
    expect(view.getUint32(40, true)).toBe(8)
    expect(wav.byteLength).toBe(44 + 8)
    expect(view.getInt16(44, true)).toBe(0)
    expect(view.getInt16(46, true)).toBe(32767)
    expect(view.getInt16(48, true)).toBe(-32768)
    expect(view.getInt16(50, true)).toBe(16383)
  })

  it('limita amostras fora de [-1, 1]', () => {
    const wav = wavFromSamples(new Float32Array([3, -3]))
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
    expect(view.getInt16(44, true)).toBe(32767)
    expect(view.getInt16(46, true)).toBe(-32768)
  })
})
