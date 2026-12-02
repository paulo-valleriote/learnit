// Spec, seção 3: o que fazer com a Nota aberta quando o disco muda por fora.
// `disk` é o texto que está no arquivo agora (`undefined` se sumiu ou ficou ilegível); `saved` é o último que o app viu nele.
export type Change = 'keep' | 'reload' | 'conflict' | 'gone'

export function externalChange(disk: string | undefined, saved: string, pending: boolean): Change {
  if (disk === undefined) return pending ? 'conflict' : 'gone'
  if (disk === saved) return 'keep'
  return pending ? 'conflict' : 'reload'
}
