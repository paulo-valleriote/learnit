import { useEffect, useState } from 'react'
import type { OrganizeRun } from '../shared/api'
import { message } from './message'

interface Props {
  run: OrganizeRun
  /** Volta para a Versão organizada do Assunto que está gerando. */
  onBack: (subject: string) => void
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/** Barra inferior enquanto Organizar roda: continua na navegação, mostra o tempo e deixa cancelar ou voltar. */
export function OrganizeBar({ run, onBack }: Props) {
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState('')
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const cancel = () => void window.learnit.cancelOrganize().catch((reason) => setError(message(reason)))

  return (
    <div className="bottom-bar" role="status">
      <span>
        Organizing {run.subject}… {clock(Math.max(0, Math.floor((now - run.started) / 1000)))}
      </span>
      <button onClick={() => onBack(run.subject)}>Back to Organized version</button>
      <button onClick={cancel}>Cancel</button>
      {error && <span role="alert">{error}</span>}
    </div>
  )
}
