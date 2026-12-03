import { useState } from 'react'
import type { ClaudeState } from '../shared/api'
import { message } from './message'
import { useClaude } from './useClaude'

const LABEL: Record<ClaudeState['status'], string> = {
  ready: 'Claude Code: connected',
  missing: 'Claude Code: not found',
  outdated: 'Claude Code: update needed',
  'logged-out': 'Claude Code: not signed in',
  broken: 'Claude Code: could not be checked',
}

/** Estado do Claude Code com o comando a copiar e "Check again". Usado no primeiro uso, no rodapé e nas Configurações. */
export function ClaudeStatus({ compact = false }: { compact?: boolean }) {
  const { state, checking, error, check } = useClaude()
  const [copyError, setCopyError] = useState('')

  return (
    <div className={compact ? 'claude compact' : 'claude'} aria-live="polite">
      <p>{state ? LABEL[state.status] : error ? LABEL.broken : 'Checking Claude Code…'}</p>
      {state?.status === 'outdated' && <p>Minimum version {state.minimum}. Found {state.version}.</p>}
      {state?.command && (
        <div className="claude-command">
          <code>{state.command}</code>
          <button onClick={() => void window.learnit.copyText(state.command!).catch((reason) => setCopyError(message(reason)))}>
            Copy command
          </button>
        </div>
      )}
      <button onClick={check} disabled={checking}>
        {checking ? 'Checking…' : 'Check again'}
      </button>
      {(error || copyError) && <p role="alert">{error || copyError}</p>}
    </div>
  )
}
