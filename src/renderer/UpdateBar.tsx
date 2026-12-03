import { useEffect, useState } from 'react'
import type { UpdateState } from '../shared/api'

/** Barra inferior com o link da versão nova; some sem aviso ou com a verificação desligada. */
export function UpdateBar() {
  const [state, setState] = useState<UpdateState>()

  useEffect(() => {
    void window.learnit.getUpdates().then(setState, () => undefined)
    return window.learnit.onUpdatesChange(setState)
  }, [])

  const notice = state?.enabled ? state.notice : undefined
  if (!notice) return null
  return (
    <div className="bottom-bar" role="status">
      <span>
        <a
          href={notice.url}
          onClick={(event) => {
            event.preventDefault()
            void window.learnit.openLink(notice.url)
          }}
        >
          learn it {notice.version} is available
        </a>
      </span>
    </div>
  )
}
