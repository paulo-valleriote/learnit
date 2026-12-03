// Janela que imprime o PDF dos Slides (spec, seção 10): partition próprio e efêmero, sem preload, só o arquivo
// temporário e imagens `data:`; permissões negadas. Destruída ao fim, mesmo em falha. Não é testada em unidade:
// o e2e confere o PDF gerado.
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { BrowserWindow, session } from 'electron'
import { lockContents } from './security'
import { pdfWindowPrefs } from './slides-pdf'

export async function renderPdf(htmlFile: string): Promise<Buffer> {
  const partition = `pdf-${randomUUID()}`
  const target = session.fromPartition(partition)
  const fileUrl = pathToFileURL(htmlFile).href
  target.webRequest.onBeforeRequest(({ url }, callback) => {
    callback({ cancel: !(url === fileUrl || url.startsWith('data:')) })
  })
  target.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  target.setPermissionCheckHandler(() => false)
  target.setDevicePermissionHandler(() => false)

  const window = new BrowserWindow({ show: false, width: 1280, height: 720, webPreferences: pdfWindowPrefs(partition) })
  try {
    // Sem navegação nem janela nova (spec, seção 10), mesmo que o contexto geral não tenha passado por aqui.
    lockContents(window.webContents)
    await window.loadURL(fileUrl)
    return await window.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true })
  } finally {
    window.destroy()
  }
}
