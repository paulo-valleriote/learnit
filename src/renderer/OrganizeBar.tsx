import { useEffect, useState } from 'react'
import type { OrganizeRun } from '../shared/api'
import { message } from './message'

interface Props {
  run: OrganizeRun
  /** Volta para a geração do Assunto que está rodando (Versão organizada ou Slides). */
  onBack: (subject: string, kind: OrganizeRun['kind']) => void
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/** Barra inferior enquanto Organizar ou Slides rodam: continuam na navegação, mostram o tempo e deixam cancelar ou voltar. */
export function OrganizeBar({ run, onBack }: Props) {
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState('')
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const cancel = () => void window.learnit.cancelOrganize().catch((reason) => setError(message(reason)))

  return (
    <div className="bottom-bar">
      <span>
        {/* Só a frase é anunciada; o relógio muda a cada segundo e fica fora da região viva. */}
        <span role="status">
          {run.kind === 'slides' ? 'Generating slides for' : 'Organizing'} {run.subject}…
        </span>{' '}
        {clock(Math.max(0, Math.floor((now - run.started) / 1000)))}
      </span>
      <button onClick={() => onBack(run.subject, run.kind)}>{run.kind === 'slides' ? 'Back to Slides' : 'Back to Organized version'}</button>
      <button onClick={cancel}>Cancel</button>
      {error && <span role="alert">{error}</span>}
    </div>
  )
}
