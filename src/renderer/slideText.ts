/** Texto desenhado num slide, para o leitor de tela: o SVG entra como imagem e o conteúdo dele não é lido. */
export function slideText(svg: string): string {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  return Array.from(doc.querySelectorAll('text'), (node) => node.textContent?.trim())
    .filter(Boolean)
    .join(' ')
}
