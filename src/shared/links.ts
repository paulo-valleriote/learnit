// Spec, seção 10: só `http(s)` abre no navegador; qualquer outro esquema vira texto.
export function isWebLink(url: string | undefined): url is string {
  const parsed = URL.parse(url ?? '')
  return parsed?.protocol === 'http:' || parsed?.protocol === 'https:'
}
