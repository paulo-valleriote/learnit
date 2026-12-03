// PDF dos Slides (spec, seções 9 e 10): as páginas saem dos slides já validados, o HTML é montado aqui e a janela
// que imprime só abre o arquivo temporário. Funções puras e a orquestração; a janela fica em slides-pdf-window.ts.
import { createHash, randomUUID } from 'node:crypto'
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

const STYLE = `@page { size: 1280px 720px; margin: 0 }
html, body { margin: 0; padding: 0 }
img { display: block; width: 1280px; height: 720px; break-after: page }
img:last-child { break-after: auto }`

// Só o estilo desta página, por hash: nada inline livre e nenhuma conexão (spec, seção 10).
const STYLE_HASH = createHash('sha256').update(STYLE).digest('base64')

/** HTML das páginas: uma imagem por página, em 1280×720 px. Sem script; CSP sem rede e só imagens `data:`. */
export function pdfHtml(pages: string[]): string {
  const body = pages
    .map((svg) => `<img src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}" alt="">`)
    .join('\n')
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'sha256-${STYLE_HASH}'; connect-src 'none'">
<title>Slides</title>
<style>${STYLE}</style>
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
  /** Grava um arquivo novo (`wx`): nunca sobrescreve nem trunca. */
  write(path: string, data: Buffer): Promise<void>
  /** Troca o arquivo de destino pelo parcial de uma vez, no mesmo diretório. */
  rename(from: string, to: string): Promise<void>
  /** Apaga um arquivo ou pasta; ausente não é erro. */
  remove(path: string): Promise<void>
  /** O que está em uso agora (pasta e parcial), para o fechamento do app limpar; `undefined` quando termina. */
  track(job: { dir: string; partial: string } | undefined): void
}

// Limpeza que não pode mudar o resultado: um temporário que não apaga não vira erro de um PDF já salvo.
const settle = async (task: () => Promise<void>) => {
  try {
    await task()
  } catch {
    // Sobra no disco; o próximo fechamento ou a próxima exportação não depende dela.
  }
}

/**
 * Pergunta onde salvar antes de montar qualquer coisa; desistir não cria arquivo nem pasta. O PDF vai para um
 * parcial ao lado do destino e só então substitui o destino. Em falha, o parcial e a pasta somem e o erro sobe.
 */
export async function exportSlidesPdf(pages: string[], deps: PdfDeps): Promise<{ saved: string } | { canceled: true }> {
  if (pages.length === 0) throw new Error('No slides to export')
  const path = await deps.choose()
  if (path === undefined) return { canceled: true }
  const dir = await deps.tempDir()
  const partial = `${path}.${randomUUID()}.partial`
  deps.track({ dir, partial })
  try {
    const htmlFile = `${dir}/slides.html`
    await deps.write(htmlFile, Buffer.from(pdfHtml(pages), 'utf8'))
    const pdf = await deps.render(htmlFile)
    await deps.write(partial, pdf)
    await deps.rename(partial, path)
  } catch (error) {
    await settle(() => deps.remove(partial))
    throw error
  } finally {
    await settle(() => deps.remove(dir))
    deps.track(undefined)
  }
  return { saved: path }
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
