import { useEffect, useRef, useState } from 'react'
import type { DictationInterrupt } from '../../shared/api'
import { wavFromSamples } from '../../shared/wav'
import { message } from '../message'
import { openMicrophone, type Microphone } from './capture'
import { createOrderedQueue } from './queue'
import { createSegmenter } from './segmenter'

/** Spec, seção 6: para sozinho depois de 3 min sem fala. */
export const SILENCE_STOP_MS = 180_000

export type Phase = 'idle' | 'preparing' | 'recording' | 'stopping'

/** Por que a sessão parou sem a pessoa pedir. */
type StopReason = DictationInterrupt | 'silence' | 'mic'

/** Texto de um trecho pronto. `first`: é o primeiro da sessão, o que substitui a seleção. */
export interface Piece {
  text: string
  paragraph: boolean
  first: boolean
}

export interface DictationView {
  phase: Phase
  level: number
  /** Trechos que ainda não viraram texto. */
  left: number
  /** Aviso curto da sessão (sem fala, parada sozinha, microfone trocado). */
  notice?: string
  /** O motor falhou duas vezes no mesmo trecho: a fila espera "Try again" ou "Discard". */
  failed?: string
}

interface Job {
  wav: Uint8Array
  paragraph: boolean
}

const MICROPHONE_BLOCKED =
  'Microphone access is blocked. Allow learn it to use the microphone in Windows Settings, then try again.'

interface Session {
  mic?: Microphone
  /** Parar pedido enquanto o microfone ainda abria (Stop, Ctrl+D, bloqueio): vale quando ele abrir. */
  stopAsked?: { reason?: StopReason }
  /** A sessão já encerrou a captura; só falta a fila esvaziar para terminar. */
  stopping?: boolean
  segmenter: ReturnType<typeof createSegmenter>
  queue: ReturnType<typeof createOrderedQueue<Job, string>>
  delivered: number
  notice?: string
}

/**
 * Uma sessão de Ditado: microfone, trechos, motor e fila. O texto chega por `deliver`, na ordem dos trechos;
 * quem decide onde ele entra é quem chama. O áudio fica só na memória.
 */
export function useDictation({
  deliver,
  onFinish,
}: {
  deliver: (piece: Piece) => void
  /** Sessão encerrada com o total de trechos entregues (0 = sem fala). */
  onFinish: (delivered: number) => void
}) {
  const [view, setView] = useState<DictationView>({ phase: 'idle', level: 0, left: 0 })
  const deliverRef = useRef(deliver)
  const finishRef = useRef(onFinish)
  deliverRef.current = deliver
  finishRef.current = onFinish

  const session = useRef<Session | undefined>(undefined)

  const update = (patch: Partial<DictationView>) => setView((current) => ({ ...current, ...patch }))

  // Espera a fila; se esvaziou, a sessão termina. Chamado de novo pelo "Try again" e "Discard".
  const settle = async () => {
    const current = session.current
    if (!current) return
    await current.queue.idle()
    // Só termina depois de parar: com o microfone aberto, a sessão segue (Try again não encerra a gravação).
    if (!current.stopping || current.queue.isHalted() || current.queue.remaining() > 0) return
    const { delivered, notice } = current
    session.current = undefined
    // O aviso (parada sozinha, microfone trocado) fica até a próxima sessão ou "Dismiss".
    update({ phase: 'idle', left: 0, notice: delivered === 0 && !notice ? 'No speech detected' : notice, failed: undefined })
    finishRef.current(delivered)
  }

  const stop = async (reason?: StopReason) => {
    const current = session.current
    if (!current || current.stopping) return
    // Microfone ainda abrindo: o parar vale assim que ele abrir (start), senão a gravação começaria depois do pedido.
    if (!current.mic) return void (current.stopAsked = { reason })
    current.stopping = true
    current.mic.close()
    current.mic = undefined
    if (reason === 'silence') current.notice = 'Stopped after 3 minutes without speech.'
    if (reason === 'suspend') current.notice = 'Stopped because Windows was suspended.'
    if (reason === 'lock') current.notice = 'Stopped because Windows was locked.'
    if (reason === 'mic') current.notice = 'Stopped: the microphone was disconnected. The speech captured so far was kept.'
    update({ phase: 'stopping', level: 0 })
    for (const segment of current.segmenter.flush().segments) {
      current.queue.push({ wav: wavFromSamples(segment.samples), paragraph: segment.paragraph })
    }
    await settle()
  }

  // Cancela a sessão: para o microfone e descarta o que falta, sem entregar nem gravar nada (Nota ou Assunto apagados).
  const cancel = () => {
    const current = session.current
    if (!current) return
    current.mic?.close()
    current.mic = undefined
    current.queue.clear()
    session.current = undefined
    update({ phase: 'idle', level: 0, left: 0, notice: undefined, failed: undefined })
  }

  const start = async (microphone?: string): Promise<void> => {
    if (session.current) return
    const queue = createOrderedQueue<Job, string>({
      run: (job) => window.learnit.transcribe(job.wav),
      onResult: (job, text) => {
        const current = session.current
        if (!current) return
        if (text) {
          deliverRef.current({ text, paragraph: job.paragraph, first: current.delivered === 0 })
          current.delivered++
        }
        update({ left: current.queue.remaining() })
      },
      onHalt: (reason) => update({ failed: message(reason), left: queue.remaining() }),
    })
    const current: Session = { segmenter: createSegmenter(), queue, delivered: 0 }
    session.current = current
    update({ phase: 'preparing', level: 0, left: 0, notice: undefined, failed: undefined })

    // O motor sobe em paralelo: os trechos já ficam na fila, esperando o aquecimento.
    void window.learnit.ensureEngine().then(
      () => current === session.current && update({ phase: current.mic ? 'recording' : 'preparing' }),
      (reason) => {
        // Motor não subiu: a fila para como numa falha de trecho, com "Try again" e "Discard".
        if (current === session.current) current.queue.halt(reason)
      },
    )

    const onBlock = (samples: Float32Array) => {
      const live = session.current
      if (!live?.mic) return
      const { segments, level } = live.segmenter.push(samples)
      update({ level })
      for (const segment of segments) {
        live.queue.push({ wav: wavFromSamples(segment.samples), paragraph: segment.paragraph })
      }
      update({ left: live.queue.remaining() })
      if (live.segmenter.silenceMs() >= SILENCE_STOP_MS) void stop('silence')
    }

    // Sem o ganho salvo o Ditado ainda funciona, sem reforço.
    const gain = await window.learnit.getMicGain().catch(() => 0)
    try {
      current.mic = await openMicrophone(microphone, onBlock, () => void stop('mic'), gain)
    } catch (error) {
      const name = (error as Error).name
      if (microphone && (name === 'NotFoundError' || name === 'OverconstrainedError')) {
        // Microfone escolhido sumiu: usa o padrão e avisa (spec, seção 6).
        try {
          current.mic = await openMicrophone(undefined, onBlock, () => void stop('mic'), gain)
          current.notice = 'The chosen microphone is missing; using the default one.'
        } catch (fallback) {
          return fail(fallback as Error)
        }
      } else {
        return fail(error as Error)
      }
    }
    if (session.current !== current) return
    update({ phase: 'recording', notice: current.notice })
    if (current.stopAsked) return void stop(current.stopAsked.reason)

    function fail(error: Error) {
      current.mic?.close()
      current.mic = undefined
      const name = error.name
      const text =
        name === 'NotAllowedError' || name === 'SecurityError'
          ? MICROPHONE_BLOCKED
          : name === 'NotFoundError'
            ? 'No microphone found. Connect one and try again.'
            : `Dictation could not start. ${message(error)}`
      session.current = undefined
      update({ phase: 'idle', level: 0, left: 0, failed: text })
    }
  }

  const toggle = (microphone?: string): void => {
    const phase = session.current?.mic ? 'live' : session.current ? 'busy' : 'idle'
    if (phase === 'idle') void start(microphone)
    else if (phase === 'live') void stop()
  }

  // Suspender ou bloquear o Windows para o Ditado; o que já foi dito continua no texto.
  useEffect(() => window.learnit.onDictationInterrupt((reason) => void stop(reason)), [])

  return {
    view,
    start,
    stop: () => stop(),
    /** Para sem entregar o que falta. */
    cancel,
    toggle,
    /** Segue com a fila: repete o trecho parado. */
    retry: () => {
      session.current?.queue.retry()
      update({ failed: undefined })
      void settle()
    },
    /** Descarta o trecho parado e segue com os próximos. */
    discard: () => {
      session.current?.queue.discard()
      update({ failed: undefined })
      void settle()
    },
    /** Há sessão em curso (gravando, preparando ou transcrevendo o final). */
    busy: () => session.current !== undefined,
    /** A fila parou e espera "Try again" ou "Discard". */
    halted: () => session.current?.queue.isHalted() ?? false,
    /** Tira o aviso da sessão anterior. */
    dismiss: () => update({ notice: undefined }),
  }
}
