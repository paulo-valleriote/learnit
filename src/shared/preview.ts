// Segunda linha de uma Nota sem título próprio: o título automático já é a data, então mostra o começo do texto.
const AUTO_TITLE = /^\d{4}-\d{2}-\d{2} \d{2}\.\d{2}(?: \(\d+\))?$/

export const isAutoTitle = (title: string): boolean => AUTO_TITLE.test(title)

/** Primeira linha com texto, sem a marca de Markdown do começo; vazio se não há texto. */
export function preview(body: string): string {
  const line = /^.*\S.*$/m.exec(body)?.[0] ?? ''
  return line.trim().replace(/^(?:#{1,6}|>|[-*+]|\d+[.)])\s+/, '').slice(0, 80)
}
