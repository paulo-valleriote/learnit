import { webLink } from '../shared/links'

// Abre só links `http(s)`, no navegador padrão; o processo principal confere de novo o que a interface pediu.
export async function openWebLink(url: unknown, open: (url: string) => Promise<void>): Promise<boolean> {
  const link = webLink(typeof url === 'string' ? url : undefined)
  if (link === undefined) return false
  await open(link)
  return true
}
