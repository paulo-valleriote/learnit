import { useEffect, useState } from 'react'
import type { FolderState } from '../shared/api'
import { FirstUse } from './FirstUse'
import { FolderMissing } from './FolderMissing'
import { Library } from './Library'

export function App() {
  const [state, setState] = useState<FolderState>()

  const reload = () => window.learnit.getFolder().then(setState)

  useEffect(() => {
    void reload()
    return window.learnit.onFolderChange((missing) => setState((current) => current && { ...current, missing }))
  }, [])

  return (
    <>
      <header className="titlebar">learn it</header>
      {state &&
        (state.folder ? (
          <>
            {/* Fica montada enquanto a pasta falta: o texto em edição não se perde. */}
            <div hidden={state.missing}>
              <Library key={state.folder} folder={state.folder} onFolder={(folder) => setState({ ...state, folder, missing: false })} />
            </div>
            {state.missing && (
              <FolderMissing
                folder={state.folder}
                onRetry={() => void reload()}
                onDone={(folder) => setState({ ...state, folder, missing: false })}
              />
            )}
          </>
        ) : (
          <FirstUse suggested={state.suggested} onDone={(folder) => setState({ ...state, folder })} />
        ))}
    </>
  )
}
