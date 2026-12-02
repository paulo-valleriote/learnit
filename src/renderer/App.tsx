import { useEffect, useState } from 'react'
import type { FolderState } from '../shared/api'
import { FirstUse } from './FirstUse'
import { Library } from './Library'

export function App() {
  const [state, setState] = useState<FolderState>()

  useEffect(() => {
    void window.learnit.getFolder().then(setState)
  }, [])

  return (
    <>
      <header className="titlebar">learn it</header>
      {state &&
        (state.folder ? (
          <Library key={state.folder} folder={state.folder} onFolder={(folder) => setState({ ...state, folder })} />
        ) : (
          <FirstUse suggested={state.suggested} onDone={(folder) => setState({ ...state, folder })} />
        ))}
    </>
  )
}
