import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, open, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { hermeticEnv } from './hermetico'

// Com LEARNIT_EXE o mesmo teste roda contra o app instalado; sem ele, contra o build local.
const installed = process.env.LEARNIT_EXE
const executablePath = installed ?? (createRequire(resolve('package.json'))('electron') as string)

let userData: string
let args: string[]
let app: ElectronApplication
let page: Page
let notesFolder: string
let otherFolder: string | undefined

test.beforeAll(async () => {
  userData = await mkdtemp(join(tmpdir(), 'learnit-e2e-'))
  notesFolder = await mkdtemp(join(tmpdir(), 'learnit-e2e-notes-'))
  args = [...(installed ? [] : [resolve('.')]), `--user-data-dir=${userData}`]
  app = await electron.launch({ executablePath, args, env: hermeticEnv() })
  page = await app.firstWindow()
})

test.afterAll(async () => {
  await app?.close()
  for (const folder of [userData, notesFolder, otherFolder]) {
    if (folder) await rm(folder, { recursive: true, force: true, maxRetries: 5 })
  }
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
  // Segundo passo do primeiro uso: IA com Claude Code, opcional.
  await page.getByRole('button', { name: 'Skip for now' }).click()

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

  app = await electron.launch({ executablePath, args, env: hermeticEnv() })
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
  otherFolder = other
})

// Spec, seção 3: mudanças e falhas do disco. Os testes abaixo usam a pasta da suíte e, no fim, a raiz some.
const fileOf = (subject: string, file: string) => join(notesFolder, subject, file)

// A suíte anterior deixa a pasta de teste; esta volta a ela pelo mesmo caminho da interface.
const useNotesFolder = async () => {
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
  }, notesFolder)
  await page.getByRole('button', { name: 'Settings' }).click()
  await inDialog('Choose another folder').click()
  await expect(page.getByRole('button', { name: 'Sagas', exact: true })).toBeVisible()
}
const notesOf = async (subject: string) => (await filesIn(subject)).filter((name) => name.endsWith('.md'))

test('mudança por fora: sem pendência, a Nota aberta recarrega em silêncio', async () => {
  await useNotesFolder()
  await addSubject('Externo')
  await newNote('texto')
  await expect.poll(() => notesOf('Externo')).toHaveLength(1)
  const [file] = await notesOf('Externo')
  await page.waitForTimeout(1500)
  await writeFile(fileOf('Externo', file!), '---\ncreated: 2026-01-01T10:00:00Z\n---\n\nescrito lá fora')
  await expect(page.getByRole('textbox', { name: 'Note text' })).toHaveValue('escrito lá fora')
  await expect(page.getByRole('status')).toHaveCount(0)
})

test('mudança por fora com texto pendente: o texto vira `(conflict)` e a pessoa é avisada', async () => {
  await page.getByRole('textbox', { name: 'Note text' }).fill('meu texto')
  const [file] = await notesOf('Externo')
  await writeFile(fileOf('Externo', file!), '---\ncreated: 2026-01-01T10:00:00Z\n---\n\nde fora')
  await expect(page.getByRole('status')).toContainText('(conflict).md')
  await expect(page.getByRole('textbox', { name: 'Note text' })).toHaveValue('meu texto')
  await expect.poll(() => notesOf('Externo')).toHaveLength(2)
  expect(await readFile(fileOf('Externo', file!), 'utf8')).toContain('de fora')
})

test('Nota aberta apagada por fora, sem pendência, some da lista e fecha', async () => {
  // A aberta agora é a de conflito: é ela que sai, e a original continua na lista.
  const [conflict] = (await notesOf('Externo')).filter((name) => name.includes('(conflict)'))
  await page.waitForTimeout(1500)
  await rm(fileOf('Externo', conflict!))
  await expect(page.getByRole('textbox', { name: 'Note text' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /conflict/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^\d{4}-/ })).toHaveCount(1)
})

test('Nota ilegível aparece com o motivo, não abre para editar e aceita renomear', async () => {
  const bytes = Buffer.from([0x61, 0xff, 0xfe])
  await writeFile(fileOf('Externo', 'ruim.md'), bytes)
  await expect(page.getByRole('button', { name: /ruim/ })).toContainText('not UTF-8')
  await page.getByRole('button', { name: /ruim/ }).click()
  await expect(page.getByRole('alert')).toContainText("Can't open this note")
  await expect(page.getByRole('textbox', { name: 'Note text' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()

  await app.evaluate(({ shell }) => {
    ;(globalThis as { revealed?: string[] }).revealed = []
    shell.showItemInFolder = (path) => (globalThis as { revealed?: string[] }).revealed?.push(path)
  })
  await page.getByRole('button', { name: 'Show in Explorer' }).click()
  await expect.poll(() => app.evaluate(() => (globalThis as { revealed?: string[] }).revealed?.at(-1))).toContain('ruim.md')

  const title = page.getByRole('textbox', { name: 'Title' })
  await title.fill('ruim2')
  await title.press('Enter')
  await expect.poll(() => notesOf('Externo')).toContain('ruim2.md')
  expect(await readFile(fileOf('Externo', 'ruim2.md'))).toEqual(bytes)
  await rm(fileOf('Externo', 'ruim2.md'))
})

test('falha ao salvar: aviso, "Copy text", novas tentativas e pergunta ao fechar', async () => {
  await newNote()
  const title = await page.getByRole('textbox', { name: 'Title' }).inputValue()
  // No Windows, a troca do arquivo falha enquanto outro processo o tem aberto sem permissão de apagar.
  const busy = await open(fileOf('Externo', `${title}.md`), 'r')
  try {
    await page.getByRole('textbox', { name: 'Note text' }).fill('texto que não entrou')
    await expect(page.getByRole('alert')).toContainText('Not saved.')
    await expect(page.getByRole('button', { name: 'Copy text' })).toBeVisible()

    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close())
    await expect(page.getByRole('dialog')).toContainText('Close with text not saved?')
    await inDialog('Keep open').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  } finally {
    await busy.close()
  }
  // Nova tentativa automática, sem clicar.
  await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 10_000 })
  expect(await readFile(fileOf('Externo', `${title}.md`), 'utf8')).toContain('texto que não entrou')
})

test('pasta raiz indisponível: tela com o caminho, sem recriar, e "Try again" volta', async () => {
  // A pasta não pode ser apagada com o app aberto (o watcher a segura no Windows); a configuração, lida na abertura, aponta para outra.
  const gone = join(userData, 'sumida')
  const settingsFile = join(userData, 'settings.json')
  await app.close()
  await writeFile(settingsFile, JSON.stringify({ ...JSON.parse(await readFile(settingsFile, 'utf8')), folder: gone }))
  app = await electron.launch({ executablePath, args, env: hermeticEnv() })
  page = await app.firstWindow()

  const heading = page.getByRole('heading', { name: "Your notes folder isn't available" })
  await expect(heading).toBeVisible()
  await expect(page.locator('main.first-use code')).toHaveText(gone)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(heading).toBeVisible()
  await expect(readdir(gone)).rejects.toThrow()

  await mkdir(gone)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('navigation', { name: 'Subjects' })).toBeVisible()
})

// Spec, seção 4: colunas e gavetas nos pontos de quebra; a janela volta ao tamanho padrão no fim.
const setWidth = async (width: number) => {
  await app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0]!.setContentSize(w, 800), width)
  await page.waitForFunction((w) => window.innerWidth === w, width)
}

test('larguras: colunas e gavetas, fechadas com Esc e clique fora', async () => {
  const subjects = page.getByRole('navigation', { name: 'Subjects' })
  const notes = page.getByRole('region', { name: 'Notes' })
  const drawers = page.getByRole('toolbar', { name: 'Drawers' })
  const drawerButton = (name: string) => drawers.getByRole('button', { name, exact: true })

  await setWidth(1000)
  await expect(subjects).toBeVisible()
  await expect(notes).toBeVisible()
  await expect(drawers).toHaveCount(0)
  // As colunas vão até o fim da janela.
  const bottom = await page.locator('.columns').evaluate((el) => el.getBoundingClientRect().bottom - window.innerHeight)
  expect(Math.abs(bottom)).toBeLessThan(1)

  await setWidth(800)
  await expect(subjects).toBeHidden()
  await expect(notes).toBeVisible()
  await drawerButton('Subjects').click()
  await expect(subjects).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(subjects).toBeHidden()
  await drawerButton('Subjects').click()
  await expect(subjects).toBeVisible()
  // Clique direto na tela: fora da gaveta, sem esperar que a folha seja clicável.
  await page.mouse.click(600, 400)
  await expect(subjects).toBeHidden()

  await setWidth(680)
  await expect(notes).toBeHidden()
  await drawerButton('Notes').click()
  await expect(notes).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(notes).toBeHidden()

  await setWidth(1280)
  await expect(subjects).toBeVisible()
  await expect(notes).toBeVisible()
})

test('Configurações: aviso de privacidade e "Open logs folder" abre a pasta do log', async () => {
  await setWidth(1280)
  const logs = await app.evaluate(({ app }) => app.getPath('logs'))
  await app.evaluate(({ shell }) => {
    const opened: string[] = []
    ;(globalThis as { opened?: string[] }).opened = opened
    shell.openPath = async (path) => {
      opened.push(path)
      return ''
    }
  })

  await page.getByRole('button', { name: 'Settings' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('combobox', { name: 'Appearance' })).toBeVisible()
  await expect(dialog).toContainText('sends nothing anywhere')
  await dialog.getByRole('button', { name: 'Open logs folder' }).click()
  await expect.poll(() => app.evaluate(() => (globalThis as { opened?: string[] }).opened)).toEqual([logs])
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  // O log tem os eventos da seção 11 e nunca o caminho da pasta das Notas.
  const content = await readFile(join(logs, 'learnit.log'), 'utf8')
  expect(content).toContain('"event":"app-start"')
  expect(content).not.toContain(notesFolder)
})

test('modelo de transcrição: Configurações mostra o estado e a confirmação tem o aviso de licença', async () => {
  // Nada é baixado: a confirmação só é aberta e fechada.
  await page.getByRole('button', { name: 'Settings' }).click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await expect(settings).toContainText('Not downloaded')
  await settings.getByRole('button', { name: 'Download' }).click()
  const confirm = page.getByRole('dialog', { name: 'Transcription model' })
  await expect(confirm).toContainText('License: MIT')
  await expect(confirm.getByRole('button', { name: 'Download' })).toBeVisible()
  await confirm.getByRole('button', { name: 'Close' }).click()
  await expect(confirm).toBeHidden()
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
