// Repetição da chamada de Organizar e de Slides (spec, seção 7): resposta quebrada ou fora do schema repete 1 vez;
// falhando, erro. A conferência de cada caso (o que é um resultado válido) entra por `check`.
import { checkOrganized, type Result } from './organize'
import { OrganizeError, type OrganizeCall } from './organize-call'

type Check<T> = { ok: true; value: T } | { ok: false; reason: string; refusal?: string }

/** Confere a saída; repete só quando ela veio quebrada ou fora do schema. Recusa total e demais erros passam direto. */
export async function generationChecked<T>({
  check,
  call,
}: {
  check: (value: unknown) => Check<T>
  call: () => Promise<OrganizeCall>
}): Promise<{ result: T; call: OrganizeCall }> {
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
    const checked = check(out.value)
    if (checked.ok) return { result: checked.value, call: out }
    if (checked.refusal) throw new OrganizeError('refused', `Not organized: ${checked.refusal}`)
    reason = checked.reason
  }
  throw new OrganizeError('broken', `Claude Code returned an invalid result twice (${reason}). Nothing was saved.`)
}

/** Versão organizada: a conferência do formato A4 (spec, seção 8). */
export function organizeChecked({ count, call }: { count: number; call: () => Promise<OrganizeCall> }): Promise<{ result: Result; call: OrganizeCall }> {
  return generationChecked({ check: (value) => checkOrganized(value, count), call })
}
