import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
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

const inDialog = (name: string) => page.getByRole('dialog').getByRole('button', { name })
const newNote = async (text?: string) => {
  await page.getByRole('button', { name: '+ Note' }).click()
  // A anterior continua na tela até a nova abrir; a nova tem a data como título.
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(/^\d{4}-\d\d-\d\d /)
  if (text) await page.getByRole('textbox', { name: 'Note text' }).fill(text)
}
const addSubject = async (name: string) => {
  await page.getByRole('button', { name: '+ Subject' }).click()
  await page.getByRole('textbox', { name: 'Subject name' }).fill(name)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}
const filesIn = (...path: string[]) => readdir(join(notesFolder, ...path))

test('mover a Nota e renomear o Assunto levando `_generated`', async () => {
  await mkdir(join(notesFolder, 'Saga', '_generated'))
  await addSubject('Redes')
  await page.getByRole('button', { name: 'Saga', exact: true }).click()
  await page.getByRole('button', { name: 'Move', exact: true }).click()
  await page.getByRole('button', { name: 'Redes', exact: true }).last().click()
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveCount(0)
  expect(await filesIn('Redes')).toEqual(['Padrão- saga-.md'])

  await page.getByRole('button', { name: 'Rename subject' }).click()
  await page.getByRole('textbox', { name: 'New subject name' }).fill('Sagas')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Sagas' })).toBeVisible()
  expect((await readdir(notesFolder)).sort()).toEqual(['Redes', 'Sagas'])
  expect(await filesIn('Sagas')).toEqual(['_generated'])
})

test('a Nota abandonada sem texto some; a esvaziada continua', async () => {
  await newNote()
  await page.getByRole('button', { name: 'Redes', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Padrão- saga-')
  expect(await filesIn('Sagas')).toEqual(['_generated'])

  await newNote('algo')
  await page.getByRole('textbox', { name: 'Note text' }).fill('')
  await page.getByRole('button', { name: 'Sagas', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Sagas' })).toBeVisible()
  expect(await filesIn('Redes')).toHaveLength(2)
})

test('excluir pede confirmação e, sem Lixeira, nada é apagado', async () => {
  await page.getByRole('button', { name: 'Redes', exact: true }).click()
  await app.evaluate(({ shell }) => {
    shell.trashItem = async () => {
      throw new Error('no recycle bin')
    }
  })
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await inDialog('Delete').click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('nothing was deleted')
  await inDialog('Cancel').click()
  await page.getByRole('button', { name: 'Delete subject' }).click()
  await inDialog('Delete').click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('nothing was deleted')
  await inDialog('Cancel').click()
  expect(await filesIn('Redes')).toHaveLength(2)

  // A Lixeira de verdade é do Windows; aqui basta saber o que seria enviado.
  await app.evaluate(({ shell }) => {
    const { rm } = process.getBuiltinModule('node:fs/promises')
    shell.trashItem = (path) => rm(path, { recursive: true })
  })
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await inDialog('Delete').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await filesIn('Redes')).toHaveLength(1)
  await page.getByRole('button', { name: 'Delete subject' }).click()
  await inDialog('Delete').click()
  await expect(page.getByRole('button', { name: 'Redes', exact: true })).toHaveCount(0)
  expect(await readdir(notesFolder)).toEqual(['Sagas'])
})

test('trocar a pasta das Notas não move nem copia nada', async () => {
  const other = await mkdtemp(join(tmpdir(), 'learnit-e2e-other-'))
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
  }, other)
  await page.getByRole('button', { name: 'Settings' }).click()
  await inDialog('Choose another folder').click()
  await expect(page.getByRole('button', { name: 'Sagas', exact: true })).toHaveCount(0)
  expect(await readdir(other)).toEqual([])
  expect(await readdir(notesFolder)).toEqual(['Sagas'])
  await rm(other, { recursive: true, force: true })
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
