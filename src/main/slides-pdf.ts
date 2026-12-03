// PDF dos Slides (spec, seções 9 e 10): as páginas saem dos slides já validados, o HTML é montado aqui e a janela
// que imprime só abre o arquivo temporário. Funções puras e a orquestração; a janela fica em slides-pdf-window.ts.
import type { WebPreferences } from 'electron'
import type { SlidesDoc } from '../shared/slides'
import { drawSlide } from './slides'

/** Páginas do PDF e da apresentação: SVG já conferidos. Revisão ganha duas: pergunta, e pergunta com resposta. */
export function slidePages(doc: SlidesDoc): { pages: string[]; skipped: number } {
  const pages: string[] = []
  let skipped = 0
  for (const slide of doc.slides) {
    if (slide.invalid || slide.svg === undefined) {
      skipped++
      continue
    }
    if (slide.revisao) pages.push(drawSlide({ tipo: 'revisao', titulo: slide.titulo, texto: '', itens: [] }, doc.idioma ?? ''))
    pages.push(slide.svg)
  }
  return { pages, skipped }
}

/** HTML das páginas: uma imagem por página, em 1280×720 px. Sem script; a CSP só libera imagens `data:`. */
export function pdfHtml(pages: string[]): string {
  const body = pages
    .map((svg) => `<img src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}" alt="">`)
    .join('\n')
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>Slides</title>
<style>
@page { size: 1280px 720px; margin: 0 }
html, body { margin: 0; padding: 0 }
img { display: block; width: 1280px; height: 720px; break-after: page }
img:last-child { break-after: auto }
</style>
</head>
<body>
${body}
</body>
</html>
`
}

export interface PdfDeps {
  /** Diálogo de salvar; `undefined` se a pessoa desistir. O diálogo do Windows já pede confirmação para sobrescrever. */
  choose(): Promise<string | undefined>
  /** Pasta nova só para este PDF; é apagada no fim, mesmo em falha. */
  tempDir(): Promise<string>
  /** Imprime o HTML do arquivo dado (a janela isolada) e devolve o PDF. */
  render(htmlFile: string): Promise<Buffer>
  write(path: string, data: Buffer): Promise<void>
  remove(dir: string): Promise<void>
}

/**
 * Pergunta onde salvar antes de montar qualquer coisa; desistir não cria arquivo nem pasta. Se algo falha depois, a
 * pasta temporária some mesmo assim e o erro sobe para a interface.
 */
export async function exportSlidesPdf(pages: string[], deps: PdfDeps): Promise<{ saved: string } | { canceled: true }> {
  const path = await deps.choose()
  if (path === undefined) return { canceled: true }
  const dir = await deps.tempDir()
  try {
    const htmlFile = `${dir}/slides.html`
    await deps.write(htmlFile, Buffer.from(pdfHtml(pages), 'utf8'))
    const pdf = await deps.render(htmlFile)
    await deps.write(path, pdf)
    return { saved: path }
  } finally {
    await deps.remove(dir)
  }
}

/**
 * Preferências da janela que imprime (spec, seção 10): partition próprio e efêmero (sem `persist:`), sandbox, sem
 * JavaScript. Sem preload: nada da app chega a essa janela.
 */
export function pdfWindowPrefs(partition: string): WebPreferences & { partition: string } {
  return {
    partition,
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    javascript: false,
    webviewTag: false,
  }
}
