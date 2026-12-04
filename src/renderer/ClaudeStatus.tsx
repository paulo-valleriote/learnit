import { useEffect, useState, type ReactNode } from 'react'
import type { ClaudeState } from '../shared/api'
import { message } from './message'
import { useClaude } from './useClaude'

export const LABEL: Record<ClaudeState['status'], string> = {
  ready: 'Claude Code: connected',
  missing: 'Claude Code: not found',
  outdated: 'Claude Code: update needed',
  'logged-out': 'Claude Code: not signed in',
  broken: 'Claude Code: could not be checked',
}

/**
 * Estado do Claude Code com o comando a copiar e "Check again". Usado no primeiro uso, no bloco de geração e nas Configurações.
 * `actions` entra na mesma linha de "Check again", à direita dele.
 */
export function ClaudeStatus({ compact = false, actions }: { compact?: boolean; actions?: ReactNode }) {
  const { state, checking, error, check } = useClaude()
  const [copyError, setCopyError] = useState('')
  const [copied, setCopied] = useState(false)

  // A confirmação some sozinha; sem ela, o clique no copiar não mostra resultado nenhum.
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  const copy = (command: string) => {
    setCopyError('')
    void window.learnit.copyText(command).then(
      () => setCopied(true),
      (reason) => setCopyError(message(reason)),
    )
  }

  const copyLabel = copied ? 'Command copied' : 'Copy command'

  return (
    <div className={compact ? 'claude compact' : 'claude'} aria-live="polite">
      <p>{state ? LABEL[state.status] : error ? LABEL.broken : 'Checking Claude Code…'}</p>
      {state?.status === 'outdated' && <p>Minimum version {state.minimum}. Found {state.version}.</p>}
      {state?.command && (
        <div className="claude-command">
          <span className="prompt" aria-hidden="true">
            $
          </span>
          <code title={state.command}>{state.command}</code>
          <button className="copy" title={copyLabel} aria-label={copyLabel} onClick={() => copy(state.command!)}>
            <span className={copied ? 'icon icon-checkmark' : 'icon icon-copy'} aria-hidden="true" />
          </button>
        </div>
      )}
      <div className="claude-actions">
        <button className="with-icon" onClick={check} disabled={checking}>
          <span className={checking ? 'icon icon-refresh spinning' : 'icon icon-refresh'} aria-hidden="true" />
          {checking ? 'Checking…' : 'Check again'}
        </button>
        {actions}
      </div>
      {(error || copyError) && <p role="alert">{error || copyError}</p>}
    </div>
  )
}
