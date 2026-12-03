import { useEffect, useState } from 'react'
import type { ClaudeState } from '../shared/api'
import { message } from './message'

/**
 * Estado do Claude Code. O processo principal avisa cada mudança, então todas as telas mostram o mesmo
 * resultado depois de um "Check again".
 */
export function useClaude() {
  const [state, setState] = useState<ClaudeState>()
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const off = window.learnit.onClaudeChange(setState)
    window.learnit.getClaude().then(setState, (reason) => setError(message(reason)))
    return off
  }, [])

  const check = () => {
    setError('')
    setChecking(true)
    window.learnit
      .checkClaude()
      .catch((reason) => setError(message(reason)))
      .finally(() => setChecking(false))
  }

  return { state, checking, error, check }
}
