import { useEffect, useState } from 'react'
import type { ModelState } from '../shared/api'

/** Estado do modelo de transcrição, atualizado pelo processo principal. */
export function useModel(): ModelState | undefined {
  const [state, setState] = useState<ModelState>()
  useEffect(() => {
    void window.learnit.getModel().then(setState)
    return window.learnit.onModelChange(setState)
  }, [])
  return state
}

export const percent = (state: ModelState) => Math.floor((state.received * 100) / state.total)

export const megabytes = (bytes: number) => `${Math.round(bytes / 1048576)} MB`
