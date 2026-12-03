// Geração em andamento (spec, seções 7 e 8): uma por vez, cancelável, com prazo de 5 min. Renomeada pelo app, o resultado
// vai para o nome novo; excluída, para sem gravar nada. Tudo que para a chamada passa por `signal`.
import { OrganizeError } from './organize-call'

export const ORGANIZE_TIMEOUT_MS = 5 * 60 * 1000

export function startJob(subject: string, { timeoutMs = ORGANIZE_TIMEOUT_MS }: { timeoutMs?: number } = {}) {
  let current: string | undefined = subject
  let done = false
  // Depois de a pessoa ter a anterior na Lixeira não há volta: cancelar, prazo e exclusão já não param a troca.
  let committing = false
  const controller = new AbortController()
  const timer = setTimeout(() => stop('Organizing took longer than 5 minutes, so it stopped. Nothing was saved.'), timeoutMs)

  // Primeiro motivo vence: cancelar depois de excluir não troca a mensagem. `false` se não deu para parar.
  const stop = (message: string): boolean => {
    if (done || committing || controller.signal.aborted) return false
    clearTimeout(timer)
    controller.abort(new OrganizeError('stopped', message))
    return true
  }

  return {
    subject: () => current,
    signal: controller.signal,
    renamed(from: string, to: string) {
      if (current === from) current = to
    },
    removed(name: string) {
      if (current !== name) return
      current = undefined
      stop('The subject was deleted while organizing. Nothing was saved.')
    },
    cancel: () => stop('Cancelled. Nothing was saved.'),
    /** Antes de mandar a anterior à Lixeira: `false` se a geração já parou. Depois disso, nada para a troca. */
    beginCommit(): boolean {
      if (controller.signal.aborted) return false
      committing = true
      clearTimeout(timer)
      return true
    },
    /** A chamada terminou (com ou sem sucesso): o prazo e o cancelamento não valem mais. */
    finish() {
      done = true
      clearTimeout(timer)
    },
  }
}
