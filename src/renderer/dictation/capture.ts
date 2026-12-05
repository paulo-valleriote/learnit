import { SAMPLE_RATE } from '../../shared/wav'

export interface Microphone {
  /** Para a captura e libera o microfone. */
  close(): void
  /** Troca o ganho (dB) com a captura aberta. */
  setGain(db: number): void
}

const linear = (db: number) => 10 ** (db / 20)

/**
 * Abre o microfone em 16 kHz mono e entrega os blocos de áudio, já com o ganho (dB) aplicado. O áudio fica só na memória.
 * Lança o erro do navegador (NotAllowedError, NotFoundError, OverconstrainedError) para quem chama decidir a frase.
 */
export async function openMicrophone(
  deviceId: string | undefined,
  onBlock: (samples: Float32Array) => void,
  onEnded: () => void = () => {},
  gainDb = 0,
): Promise<Microphone> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  })
  // Microfone tirado no meio (USB, Bluetooth): a faixa acaba e a sessão precisa saber.
  stream.getAudioTracks().forEach((track) => track.addEventListener('ended', onEnded))
  const context = new AudioContext({ sampleRate: SAMPLE_RATE })
  const source = context.createMediaStreamSource(stream)
  const boost = context.createGain()
  boost.gain.value = linear(gainDb)
  const processor = context.createScriptProcessor(4096, 1, 1)
  // O processador só dispara ligado ao destino; o ganho zero impede o eco do próprio microfone.
  const silent = context.createGain()
  silent.gain.value = 0
  processor.onaudioprocess = (event) => onBlock(new Float32Array(event.inputBuffer.getChannelData(0)))
  source.connect(boost)
  boost.connect(processor)
  processor.connect(silent)
  silent.connect(context.destination)
  return {
    setGain(db) {
      boost.gain.value = linear(db)
    },
    close() {
      processor.disconnect()
      source.disconnect()
      boost.disconnect()
      stream.getTracks().forEach((track) => track.stop())
      void context.close()
    },
  }
}

/** Microfones de entrada; os nomes só aparecem depois da permissão. */
export async function listMicrophones(): Promise<{ id: string; label: string }[]> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices
    .filter((device) => device.kind === 'audioinput' && device.deviceId !== 'default' && device.deviceId !== 'communications')
    .map((device, index) => ({ id: device.deviceId, label: device.label || `Microphone ${index + 1}` }))
}
