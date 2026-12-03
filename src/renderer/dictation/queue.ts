export interface QueueOptions<T, R> {
  run: (item: T) => Promise<R>
  onResult: (item: T, result: R) => void
  /** A fila parou: o trecho falhou nas duas tentativas. Os seguintes esperam `retry` ou `discard`. */
  onHalt: (reason: unknown) => void
}

/**
 * Processa um trecho por vez, na ordem em que chegaram. Cada trecho tenta duas vezes; se as duas
 * falharem, a fila para e guarda o que falta até a pessoa escolher (spec, seção 6).
 */
export function createOrderedQueue<T, R>({ run, onResult, onHalt }: QueueOptions<T, R>) {
  const items: T[] = []
  let attempts = 0
  let halted = false
  let cancelled = false
  let looping = false

  // Sai do laço no mesmo passo em que confere a fila vazia: um `push` logo depois sempre recomeça.
  const drain = async (): Promise<void> => {
    if (looping) return
    looping = true
    try {
      while (items.length > 0 && !halted) {
        const item = items[0]!
        try {
          const result = await run(item)
          // Cancelada enquanto transcrevia: o resultado não é entregue.
          if (cancelled) break
          items.shift()
          attempts = 0
          onResult(item, result)
        } catch (reason) {
          attempts++
          if (attempts < 2) continue
          halted = true
          attempts = 0
          onHalt(reason)
        }
      }
    } finally {
      looping = false
    }
  }

  return {
    push(item: T): void {
      items.push(item)
      void drain()
    },
    /** Espera a fila esvaziar ou parar. */
    async idle(): Promise<void> {
      while (looping) await new Promise((done) => setTimeout(done, 0))
    },
    remaining: () => items.length,
    isHalted: () => halted,
    /** Para a fila por falha fora de um trecho (o motor não subiu): espera `retry` ou `discard`. */
    halt(reason: unknown): void {
      if (halted) return
      halted = true
      attempts = 0
      onHalt(reason)
    },
    /** Descarta tudo o que falta (sessão cancelada): o trecho em curso, se houver, não é entregue. */
    clear(): void {
      items.length = 0
      cancelled = true
    },
    /** Repete o trecho parado. */
    retry(): void {
      if (!halted) return
      halted = false
      void drain()
    },
    /** Descarta o trecho parado e segue com os próximos. */
    discard(): void {
      if (!halted) return
      items.shift()
      halted = false
      void drain()
    },
  }
}
