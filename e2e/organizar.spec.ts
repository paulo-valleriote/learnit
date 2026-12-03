import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { hermeticEnv } from './hermetico'

// Claude Code falso (só no build de teste): a saída estruturada vem de um arquivo, e a entrada fica gravada para conferir.
test.skip(!!process.env.LEARNIT_EXE, 'o claude falso só existe no build de teste')

let userData: string
let notes: string
let media: string
let app: ElectronApplication
let page: Page

const SAGA = join('Saga')
const FIRST = '2026-11-30 14.32.md'
const SECOND = '2026-12-01 10.00.md'

test.beforeAll(async () => {
  userData = await mkdtemp(join(tmpdir(), 'learnit-e2e-organizar-'))
  notes = await mkdtemp(join(tmpdir(), 'learnit-e2e-organizar-notes-'))
  media = await mkdtemp(join(tmpdir(), 'learnit-e2e-organizar-media-'))
  await mkdir(join(notes, SAGA))
  await writeFile(join(notes, SAGA, FIRST), '---\ncreated: 2026-11-30T14:32:00-03:00\n---\n\nCompensa em vez de travar.')
  await writeFile(join(notes, SAGA, SECOND), '---\ncreated: 2026-12-01T10:00:00-03:00\n---\n\nSaga usa compensação para desfazer passos.')
  await writeFile(join(userData, 'settings.json'), JSON.stringify({ theme: 'light', folder: notes }))
  // Saída do falso: um trecho bate literalmente e outro não (esse Aviso fica sem destaque).
  const output = join(media, 'output.json')
  await writeFile(
    output,
    JSON.stringify({
      idioma: 'pt-BR',
      recusa: '',
      secoes: [{ titulo: 'Saga', markdown: 'Saga compensa em vez de travar.', fontes: [1, 2] }],
      avisos: [
        {
          tipo: 'lacuna',
          explicacao: 'A segunda Nota para no meio.',
          notas: [2],
          trechos: [{ nota: 2, texto: 'desfazer passos' }],
          trechos_versao: ['compensa em vez de travar'],
        },
        {
          tipo: 'possivel_erro',
          explicacao: 'Trecho que não está no documento.',
          notas: [1],
          trechos: [],
          trechos_versao: ['isto não existe'],
        },
      ],
    }),
  )
  const executablePath = createRequire(resolve('package.json'))('electron') as string
  app = await electron.launch({
    executablePath,
    args: [resolve('.'), `--user-data-dir=${userData}`],
    env: {
      ...hermeticEnv(),
      LEARNIT_FAKE_CLAUDE: '1',
      FAKE_CLAUDE_OUTPUT: output,
      FAKE_CLAUDE_INPUT_FILE: join(media, 'input.txt'),
    },
  })
  page = await app.firstWindow()
  // A tela do runner do CI é estreita e limita a janela: a largura vem do viewport, não do tamanho da tela.
  await page.setViewportSize({ width: 1280, height: 800 })
})

test.afterAll(async () => {
  await app?.close()
  for (const folder of [userData, notes, media]) await rm(folder, { recursive: true, force: true, maxRetries: 5 })
})

test('Organizar: aviso de privacidade antes da primeira geração, documento com fontes e Avisos', async () => {
  await page.getByRole('button', { name: 'Saga' }).click()
  await page.getByRole('button', { name: /^Organized version/ }).click()

  await page.getByRole('button', { name: 'Organize', exact: true }).click()
  const privacy = page.getByRole('dialog', { name: 'Send notes to Anthropic?' })
  await expect(privacy).toBeVisible()
  await expect(privacy).toContainText('2 Notes of Saga')
  await page.screenshot({ path: test.info().outputPath('organizar-privacidade.png') })
  await privacy.getByRole('button', { name: 'Send to Claude' }).click()

  await expect(page.getByText('Sends 2 Notes from Saga to Claude (claude-sonnet-5-5).')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Organize again' })).toBeVisible({ timeout: 60_000 })
  // Fontes e trecho marcado: o literal vira link; o que não bate não ganha destaque.
  await expect(page.getByRole('link', { name: 'compensa em vez de travar' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Compensa em vez de travar.' })).toHaveCount(0)
  await expect(page.getByText('Generated with claude-sonnet-5-5 in')).toBeVisible()
  await expect(page.getByText('Trecho que não está no documento.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Flags' })).toBeVisible()

  // A entrada de Claude leva as duas Notas, da mais antiga para a mais nova.
  const input = await readFile(join(media, 'input.txt'), 'utf8')
  expect(input.indexOf('Compensa em vez de travar.')).toBeLessThan(input.indexOf('desfazer passos'))
  // O arquivo gravado segue o formato da seção 8.
  const written = await readFile(join(notes, SAGA, '_generated', 'Organized version.md'), 'utf8')
  expect(written).toMatch(/^---\ngenerated: .+\nmodel: claude-sonnet-5-5\nnotes: \[/)
  await page.screenshot({ path: test.info().outputPath('organizar-documento.png') })
})

test('a fonte abre a Nota, que segue editável', async () => {
  await page.getByRole('link', { name: '2026-11-30 14.32' }).first().click()
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('2026-11-30 14.32')
  await expect(page.getByRole('textbox', { name: 'Note text' })).toHaveValue('Compensa em vez de travar.')
})

test('entre 900 e 1179 px, os Avisos ficam em gaveta aberta pelo botão', async () => {
  await page.setViewportSize({ width: 1000, height: 800 })
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(1000)
  await page.getByRole('button', { name: /^Organized version/ }).click()
  await expect(page.getByRole('navigation', { name: 'Subjects' })).toBeVisible()
  await page.getByRole('button', { name: 'Flags', exact: true }).click()
  await expect(page.getByText('Trecho que não está no documento.')).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('organizar-gaveta-1000.png') })
  await page.setViewportSize({ width: 1280, height: 800 })
})

test('abaixo de 900 px, Assuntos e Avisos seguem em gavetas e o documento ocupa a largura', async () => {
  await page.setViewportSize({ width: 760, height: 700 })
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(760)
  await page.getByRole('button', { name: /^Organized version/ }).click()
  await expect(page.getByRole('navigation', { name: 'Subjects' })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Flags', exact: true })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('organizar-largura-760.png') })
  await page.setViewportSize({ width: 1280, height: 800 })
})
