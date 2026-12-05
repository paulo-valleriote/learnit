import { createServer, type Server } from 'node:http'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { hermeticEnv } from './hermetico'

// Servidor local no lugar do GitHub: o teste nunca fala com a internet.
let server: Server
let base: string
let hits: number
let userData: string
let app: ElectronApplication | undefined

const executablePath = createRequire(resolve('package.json'))('electron') as string

async function launch(): Promise<Page> {
  app = await electron.launch({
    executablePath,
    args: [resolve('.'), `--user-data-dir=${userData}`],
    env: { ...hermeticEnv(), LEARNIT_UPDATES_URL: `${base}/releases` },
  })
  await app.evaluate(({ shell }) => {
    ;(globalThis as { opened?: string[] }).opened = []
    shell.openExternal = async (url) => {
      ;(globalThis as { opened?: string[] }).opened!.push(url)
    }
  })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1280, height: 800 })
  return page
}

// Mata o processo e espera ele sair: a trava de instância única segura o próximo app até lá.
async function close() {
  if (!app) return
  const child = app.process()
  if (child.exitCode === null && child.signalCode === null) {
    await new Promise<void>((done) => {
      child.once('exit', () => done())
      child.kill()
    })
  }
  app = undefined
}

test.beforeAll(async () => {
  hits = 0
  server = createServer((req, res) => {
    if (req.url?.startsWith('/releases')) {
      hits++
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify([{ tag_name: 'v9.9.9', draft: false }, { tag_name: 'v9.9.10', draft: true }]))
      return
    }
    res.writeHead(404).end()
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  userData = await mkdtemp(join(tmpdir(), 'learnit-e2e-update-'))
  // Pasta de Notas já escolhida, para a tela principal (com Configurações) abrir direto.
  const notes = join(userData, 'notes')
  await mkdir(notes)
  await writeFile(join(userData, 'settings.json'), JSON.stringify({ theme: 'system', folder: notes }))
})

test.afterAll(async () => {
  await close()
  server.close()
  // Os auxiliares do Electron podem segurar arquivos do perfil por um instante; a pasta temporária do sistema fica para depois.
  await rm(userData, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined)
})

test.setTimeout(60_000)

test('mostra o link da versão nova, abre só por clique e some quando desligado nas Configurações', async () => {
  const page = await launch()
  const notice = page.getByRole('link', { name: 'learn it 9.9.9 is available' })
  await expect(notice).toBeVisible()
  expect(hits).toBe(1)
  await page.screenshot({ path: test.info().outputPath('aviso-versao.png') })
  expect(await app!.evaluate(() => (globalThis as { opened?: string[] }).opened)).toEqual([])

  await notice.click()
  await expect.poll(() => app!.evaluate(() => (globalThis as { opened?: string[] }).opened)).toEqual([
    'https://github.com/paulo-valleriote/learnit/releases/tag/v9.9.9',
  ])

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('checkbox', { name: 'Check for new versions' }).uncheck()
  // A pedido, consulta na hora, mesmo dentro do dia e com a verificação automática desligada.
  await page.getByRole('button', { name: 'Check for updates' }).click()
  await expect(page.getByRole('link', { name: 'Download learn it 9.9.9' })).toBeVisible()
  expect(hits).toBe(2)
  await page.screenshot({ path: test.info().outputPath('check-for-updates.png') })
  await page.keyboard.press('Escape')
  await expect(notice).toHaveCount(0)
})
