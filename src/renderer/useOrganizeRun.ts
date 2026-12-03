import { useEffect, useState } from 'react'
import type { OrganizeRun } from '../shared/api'

/** Geração de Organizar em andamento, a mesma em todas as telas (o processo principal avisa); `undefined` se não há. */
export function useOrganizeRun(): OrganizeRun | undefined {
  const [run, setRun] = useState<OrganizeRun>()
  useEffect(() => {
    const off = window.learnit.onOrganizeRun(setRun)
    void window.learnit.getOrganizeRun().then(setRun)
    return off
  }, [])
  return run
}
