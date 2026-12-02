import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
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

test.beforeAll(async () => {
  userData = await mkdtemp(join(tmpdir(), 'learnit-e2e-'))
  args = [...(installed ? [] : [resolve('.')]), `--user-data-dir=${userData}`]
  app = await electron.launch({ executablePath, args })
  page = await app.firstWindow()
})

test.afterAll(async () => {
  await app?.close()
  await rm(userData, { recursive: true, force: true, maxRetries: 5 })
})

const windowCount = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)

test('abre a janela principal com a interface', async () => {
  await expect(page).toHaveURL('app://learnit/index.html')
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
