import { useEffect, useRef, useState } from 'react'
import type { FolderState } from '../shared/api'
import { ConfirmClose } from './ConfirmClose'
import { FirstUse } from './FirstUse'
import { FolderMissing } from './FolderMissing'
import { DownloadBar } from './DownloadBar'
import { Library, type Guard } from './Library'
import { useOrganizeRun } from './useOrganizeRun'
import { UpdateBar } from './UpdateBar'

export function App() {
  const [state, setState] = useState<FolderState>()
  const [closing, setClosing] = useState<'text' | 'dictation' | 'organize'>()
  // Organizar rodando: o fechamento pergunta antes e mata a geração (spec, seção 7).
  const organizing = useOrganizeRun()
  const organizingRef = useRef(organizing)
  organizingRef.current = organizing
  // Esperando o ditado terminar para fechar sozinho.
  const [waiting, setWaiting] = useState(false)
  const guard = useRef<Guard | undefined>(undefined)

  const reload = () => window.learnit.getFolder().then(setState)
  const closeNow = () => {
    guard.current?.abandon()
    void window.learnit.closeWindow()
  }

  useEffect(() => {
    void reload()
    const offFolder = window.learnit.onFolderChange((missing) => setState((current) => current && { ...current, missing }))
    // Vale em qualquer tela, inclusive a de primeiro uso e a de pasta indisponível.
    const offClosing = window.learnit.onClosing(() => {
      if (organizingRef.current) return setClosing('organize')
      if (!guard.current) return closeNow()
      if (!guard.current.flush()) return setClosing('text')
      // Ditado em curso: pergunta se espera o fim (que termina a fila) ou perde o que falta.
      if (guard.current.dictating()) setClosing('dictation')
      else closeNow()
    })
    return () => {
      offFolder()
      offClosing()
    }
  }, [])

  // Esperar: fecha sozinho quando o ditado acabar (a fila drena antes). Com a fila parada, não espera: o aviso fica na tela.
  useEffect(() => {
    if (!waiting) return
    const timer = window.setInterval(() => {
      const now = guard.current
      if (now?.dictating() && !now.halted()) return
      window.clearInterval(timer)
      setWaiting(false)
      if (now?.dictating()) return
      // Último trecho pode ainda não estar gravado: grava antes de fechar; se não der, pergunta.
      if (now && !now.flush()) return setClosing('text')
      closeNow()
    }, 250)
    return () => window.clearInterval(timer)
  }, [waiting])

  return (
    <>
      <header className="titlebar">learn it</header>
      {state &&
        (state.folder ? (
          <>
            {/* Fica montada enquanto a pasta falta: o texto em edição não se perde. */}
            <div className="library" hidden={state.missing}>
              <Library
                key={state.folder}
                folder={state.folder}
                guard={guard}
                onFolder={(folder) => setState({ ...state, folder, missing: false })}
              />
            </div>
            {state.missing && (
              <FolderMissing
                folder={state.folder}
                unsaved={() => guard.current?.unsaved()}
                onRetry={() => void reload()}
                onDone={(folder) => setState({ ...state, folder, missing: false })}
              />
            )}
          </>
        ) : (
          <FirstUse suggested={state.suggested} onDone={(folder) => setState({ ...state, folder })} />
        ))}
      <DownloadBar />
      <UpdateBar />
      {closing && (
        <ConfirmClose
          reason={closing}
          onKeep={() => {
            // Esperar só faz sentido com a fila andando; parada, o aviso do ditado (Try again / Discard) fica na tela.
            if (closing === 'dictation' && !guard.current?.halted()) setWaiting(true)
            setClosing(undefined)
          }}
          onClose={closeNow}
        />
      )}
    </>
  )
}
