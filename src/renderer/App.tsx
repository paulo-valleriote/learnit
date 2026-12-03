import { useEffect, useRef, useState } from 'react'
import type { FolderState } from '../shared/api'
import { ConfirmClose } from './ConfirmClose'
import { FirstUse } from './FirstUse'
import { FolderMissing } from './FolderMissing'
import { DownloadBar } from './DownloadBar'
import { Library, type Guard } from './Library'

export function App() {
  const [state, setState] = useState<FolderState>()
  const [closing, setClosing] = useState(false)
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
      if (!guard.current || guard.current.flush()) closeNow()
      else setClosing(true)
    })
    return () => {
      offFolder()
      offClosing()
    }
  }, [])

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
      {closing && <ConfirmClose onKeep={() => setClosing(false)} onClose={closeNow} />}
    </>
  )
}
