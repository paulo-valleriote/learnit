import { spawn } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

// Com LEARNIT_EXE o mesmo teste roda contra o app instalado; sem ele, contra o build local.
const installed = process.env.LEARNIT_EXE
const executablePath = installed ?? (createRequire(resolve('package.json'))('electron') as string)

let userData: string
let args: string[]
let app: ElectronApplication
let page: Page
let notesFolder: string

test.beforeAll(async () => {
  userData = await mkdtemp(join(tmpdir(), 'learnit-e2e-'))
  notesFolder = await mkdtemp(join(tmpdir(), 'learnit-e2e-notes-'))
  args = [...(installed ? [] : [resolve('.')]), `--user-data-dir=${userData}`]
  app = await electron.launch({ executablePath, args })
  page = await app.firstWindow()
})

test.afterAll(async () => {
  await app?.close()
  for (const folder of [userData, notesFolder]) await rm(folder, { recursive: true, force: true, maxRetries: 5 })
})

const windowCount = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)

test('abre a janela principal no primeiro uso, sugerindo a pasta em Documents', async () => {
  await expect(page).toHaveURL('app://learnit/index.html')
  const documents = await app.evaluate(({ app }) => app.getPath('documents'))
  await expect(page.locator('code')).toHaveText(join(documents, 'learn it'))
})

test('primeiro uso, criar Assunto, escrever e reabrir a Nota', async () => {
  // O seletor do Windows não é automatizável; devolve uma pasta temporária.
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
  }, notesFolder)
  await page.getByRole('button', { name: 'Choose another folder' }).click()
  await expect(page.locator('code')).toHaveText(notesFolder)
  await page.getByRole('button', { name: 'Continue' }).click()

  await page.getByRole('button', { name: '+ Subject' }).click()
  await page.getByRole('textbox', { name: 'Subject name' }).fill('Saga')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '+ Note' }).click()

  const title = page.getByRole('textbox', { name: 'Title' })
  await expect(title).toHaveValue(/^\d{4}-\d\d-\d\d \d\d\.\d\d$/)
  await title.fill('Padrão: saga?')
  await title.press('Enter')
  await expect(title).toHaveValue('Padrão- saga-')
  await page.getByRole('textbox', { name: 'Note text' }).fill('Compensa em vez de travar.')

  // Fecha antes do salvamento automático: fechar também grava.
  await app.close()
  expect(await readdir(join(notesFolder, 'Saga'))).toEqual(['Padrão- saga-.md'])
  expect(await readFile(join(notesFolder, 'Saga', 'Padrão- saga-.md'), 'utf8')).toMatch(
    /^---\ncreated: .+\n---\n\nCompensa em vez de travar\.$/,
  )

  app = await electron.launch({ executablePath, args })
  page = await app.firstWindow()
  await page.getByRole('button', { name: 'Saga' }).click()
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Padrão- saga-')
  await expect(page.getByRole('textbox', { name: 'Note text' })).toHaveValue('Compensa em vez de travar.')
  await expect(page.getByRole('navigation', { name: 'Subjects' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Notes' })).toBeVisible()
})

test('uma segunda instância encerra sem abrir outra janela', async () => {
  const second = spawn(executablePath, args, { stdio: 'ignore' })
  try {
    const code = await new Promise((done, fail) => second.once('exit', done).once('error', fail))
    expect(code).toBe(0)
  } finally {
    second.kill()
  }
  expect(await windowCount()).toBe(1)
})

test('a CSP impede script embutido e requisição para fora', async () => {
  const blocked = await page.evaluate(async () => {
    const directives: string[] = []
    document.addEventListener('securitypolicyviolation', (event) => directives.push(event.effectiveDirective))
    const script = document.createElement('script')
    script.textContent = 'window.injected = true'
    document.body.append(script)
    await fetch('https://example.com/').catch(() => {})
    await new Promise((done) => setTimeout(done, 100))
    return { directives, injected: 'injected' in window }
  })
  expect(blocked.injected).toBe(false)
  expect(blocked.directives).toEqual(expect.arrayContaining(['script-src-elem', 'connect-src']))
})

test('nega janela nova e navegação', async () => {
  expect(await page.evaluate(() => window.open('https://example.com/') === null)).toBe(true)
  await page.evaluate(() => location.assign('https://example.com/'))
  await page.waitForTimeout(500)
  expect(page.url()).toBe('app://learnit/index.html')
  expect(await windowCount()).toBe(1)
})
