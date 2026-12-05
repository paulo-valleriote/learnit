import { useEffect, useRef, useState } from 'react'
import { MIC_GAIN_DEFAULT, MIC_GAIN_MAX } from '../shared/mic'
import { openMicrophone, type Microphone } from './dictation/capture'
import { dbfs, FLOOR_DB } from './dictation/level'
import { rms, SPEECH_LEVEL } from './dictation/segmenter'
import { message } from './message'

interface Props {
  /** Id do microfone escolhido; vazio = padrão do Windows. */
  microphone: string
  /** Falso com o diálogo fechado: o teste para e libera o microfone. */
  open: boolean
  onError: (text: string) => void
}

/** Ganho do microfone e teste ao vivo, em dBFS, já com o ganho aplicado. Nada é gravado. */
export function MicTest({ microphone, open, onError }: Props) {
  const [gain, setGain] = useState(MIC_GAIN_DEFAULT)
  const [testing, setTesting] = useState(false)
  const [reading, setReading] = useState<{ level: number; peak: number }>()
  const [failed, setFailed] = useState('')
  const mic = useRef<Microphone | undefined>(undefined)
  const gainRef = useRef(gain)
  gainRef.current = gain

  useEffect(() => {
    void window.learnit.getMicGain().then(setGain, () => undefined)
  }, [])

  useEffect(() => {
    if (!open) setTesting(false)
  }, [open])

  useEffect(() => {
    if (!testing) return
    let cancelled = false
    let opened: Microphone | undefined
    const onBlock = (samples: Float32Array) => {
      if (cancelled) return
      let peak = 0
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
      setReading({ level: dbfs(rms(samples)), peak: dbfs(peak) })
    }
    const stop = () => setTesting(false)
    const start = (id?: string) => openMicrophone(id, onBlock, stop, gainRef.current)
    setFailed('')
    // Microfone escolhido ausente: testa o padrão, como o Ditado faz.
    void start(microphone || undefined)
      .catch((error: Error) => {
        if (microphone && (error.name === 'NotFoundError' || error.name === 'OverconstrainedError')) return start()
        throw error
      })
      .then(
        (result) => {
          if (cancelled) return result.close()
          opened = mic.current = result
          result.setGain(gainRef.current)
        },
        (error) => {
          if (cancelled) return
          setFailed(`The microphone test could not start. ${message(error)}`)
          setTesting(false)
        },
      )
    return () => {
      cancelled = true
      opened?.close()
      mic.current = undefined
      setReading(undefined)
    }
  }, [testing, microphone])

  const choose = (value: number) => {
    setGain(value)
    mic.current?.setGain(value)
    void window.learnit.setMicGain(value).catch((reason) => onError(message(reason)))
  }

  const threshold = Math.round(dbfs(SPEECH_LEVEL))

  return (
    <>
      <label className="field">
        <span>Microphone gain: +{gain} dB</span>
        <input type="range" min={0} max={MIC_GAIN_MAX} step={3} value={gain} onChange={(event) => choose(Number(event.target.value))} />
      </label>
      <button onClick={() => setTesting((value) => !value)}>{testing ? 'Stop test' : 'Test microphone'}</button>
      {testing && (
        <>
          <meter min={FLOOR_DB} max={0} value={reading?.level ?? FLOOR_DB} aria-label="Microphone test level" />
          <p className="mic-reading">
            {reading ? `Level ${Math.round(reading.level)} dBFS · peak ${Math.round(reading.peak)} dBFS` : 'Opening the microphone…'}
          </p>
          <p>
            Speak normally: your voice should stay above {threshold} dBFS, and silence below it. A peak at 0 dBFS means
            the gain is too high.
          </p>
        </>
      )}
      {failed && <p role="alert">{failed}</p>}
    </>
  )
}
