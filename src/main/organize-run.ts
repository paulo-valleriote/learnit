// Repetição da chamada de Organizar (spec, seção 7): resposta quebrada ou fora do schema repete 1 vez; falhando, erro.
import { checkOrganized, type Result } from './organize'
import { OrganizeError, type OrganizeCall } from './organize-call'

/** Confere a saída; repete só quando ela veio quebrada ou fora do schema. Recusa total e demais erros passam direto. */
export async function organizeChecked({
  count,
  call,
}: {
  count: number
  call: () => Promise<OrganizeCall>
}): Promise<{ result: Result; call: OrganizeCall }> {
  let reason = ''
  for (let attempt = 1; attempt <= 2; attempt++) {
    let out: OrganizeCall
    try {
      out = await call()
    } catch (error) {
      if (error instanceof OrganizeError && error.kind === 'broken') {
        reason = error.message
        continue
      }
      throw error
    }
    const checked = checkOrganized(out.value, count)
    if (checked.ok) return { result: checked.value, call: out }
    if (checked.refusal) throw new OrganizeError('refused', `Not organized: ${checked.refusal}`)
    reason = checked.reason
  }
  throw new OrganizeError('broken', `Claude Code returned an invalid result twice (${reason}). Nothing was saved.`)
}
