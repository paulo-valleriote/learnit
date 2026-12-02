import { isWebLink } from '../shared/links'

// Abre só links `http(s)`, no navegador padrão; o processo principal confere de novo o que a interface pediu.
export async function openWebLink(url: unknown, open: (url: string) => Promise<void>): Promise<boolean> {
  if (typeof url !== 'string' || !isWebLink(url)) return false
  await open(new URL(url).href)
  return true
}
