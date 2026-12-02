// Spec, seção 10: só `http(s)` abre no navegador; qualquer outro esquema vira texto. Com usuário ou senha no
// endereço também vira texto. Devolve o endereço normalizado, que é o mostrado e o aberto.
export function webLink(url: string | undefined): string | undefined {
  const parsed = URL.parse(url ?? '')
  if (parsed?.protocol !== 'http:' && parsed?.protocol !== 'https:') return undefined
  if (parsed.username || parsed.password) return undefined
  return parsed.href
}

export const isWebLink = (url: string | undefined): url is string => webLink(url) !== undefined
