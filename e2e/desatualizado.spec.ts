import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { hermeticEnv } from './hermetico'

// Desatualizado (spec, seção 7): criar, editar, renomear ou excluir Nota marca a Versão; desfazer tira; só a data do arquivo não marca.
// Claude Code falso só no build de teste.
test.skip(!!process.env.LEARNIT_EXE, 'o claude falso só existe no build de teste')

const SUBJECT = 'Desat'
const FIRST = '2026-12-01 10.00.md'
const SECOND = '2026-12-01 11.00.md'

let userData: string
let notes: string
let media: string
let app: ElectronApplication
let page: Page

const OUT = () => join(media, 'output.json')
const CONTROL = () => join(media, 'control.json')
const subjectDir = () => join(notes, SUBJECT)
const noteText = (created: string, body: string) => `---\ncreated: ${created}\n---\n\n${body}\n`

const openOrganized = async () => {
  await page.getByRole('button', { name: SUBJECT, exact: true }).click()
  await page.getByRole('button', { name: /^Organized version/ }).click()
}
const outdatedTag = () => page.getByText('Outdated', { exact: true })
const band = () => page.getByRole('complementary', { name: 'Outdated' })

test.beforeAll(async () => {
  userData = await mkdtemp(join(tmpdir(), 'learnit-e2e-desat-'))
  notes = await mkdtemp(join(tmpdir(), 'learnit-e2e-desat-notes-'))
  media = await mkdtemp(join(tmpdir(), 'learnit-e2e-desat-media-'))
  await mkdir(subjectDir(), { recursive: true })
  await writeFile(join(subjectDir(), FIRST), noteText('2026-12-01T10:00:00-03:00', 'Primeira nota.'))
  await writeFile(join(subjectDir(), SECOND), noteText('2026-12-01T11:00:00-03:00', 'Segunda nota.'))
  await writeFile(join(userData, 'settings.json'), JSON.stringify({ theme: 'light', folder: notes, organizeConsent: true }))
  await writeFile(
    OUT(),
    JSON.stringify({
      idioma: 'pt-BR',
      recusa: '',
      secoes: [{ titulo: SUBJECT, markdown: 'VERSAO DESATUALIZADA. Duas notas.', fontes: [1, 2] }],
      avisos: [],
    }),
  )
  await writeFile(CONTROL(), JSON.stringify({ output: OUT(), calls: join(media, 'calls.txt') }))

  const executablePath = createRequire(resolve('package.json'))('electron') as string
  app = await electron.launch({
    executablePath,
    args: [resolve('.'), `--user-data-dir=${userData}`],
    env: { ...hermeticEnv(), LEARNIT_FAKE_CLAUDE: '1', FAKE_CLAUDE_CONTROL: CONTROL() },
  })
  page = await app.firstWindow()
  // A tela do runner do CI é estreita: a largura vem do viewport.
  await page.setViewportSize({ width: 1280, height: 800 })
})

test.afterAll(async () => {
  await app?.close().catch(() => {})
  for (const folder of [userData, notes, media]) await rm(folder, { recursive: true, force: true, maxRetries: 5 })
})

test('Versão some de Desatualizada ao editar, volta ao desfazer; só a data do arquivo não marca', async () => {
  await openOrganized()
  await page.getByRole('button', { name: 'Organize', exact: true }).click()
  await expect(page.getByText('VERSAO DESATUALIZADA')).toBeVisible({ timeout: 60_000 })
  await expect(outdatedTag()).toBeHidden()

  // Editada: a lista e o documento mostram a marca e o que mudou.
  await writeFile(join(subjectDir(), FIRST), noteText('2026-12-01T10:00:00-03:00', 'Primeira nota, editada.'))
  await openOrganized()
  await expect(outdatedTag()).toBeVisible()
  await expect(band()).toContainText('Edited: 2026-12-01 10.00')

  // Desfeita: o hash volta ao salvo e a marca some.
  await writeFile(join(subjectDir(), FIRST), noteText('2026-12-01T10:00:00-03:00', 'Primeira nota.'))
  await openOrganized()
  await expect(outdatedTag()).toBeHidden()
  await expect(band()).toBeHidden()

  // Só a data do arquivo muda: não marca.
  await utimes(join(subjectDir(), FIRST), new Date('2026-12-05T09:00:00Z'), new Date('2026-12-05T09:00:00Z'))
  await openOrganized()
  await expect(outdatedTag()).toBeHidden()

  // Nota criada: marca e mostra a entrada.
  await writeFile(join(subjectDir(), '2026-12-01 12.00.md'), noteText('2026-12-01T12:00:00-03:00', 'Terceira.'))
  await openOrganized()
  await expect(outdatedTag()).toBeVisible()
  await expect(band()).toContainText('Added: 2026-12-01 12.00')
  await page.screenshot({ path: test.info().outputPath('desatualizado.png') })
  await rm(join(subjectDir(), '2026-12-01 12.00.md'))
  await openOrganized()
  await expect(outdatedTag()).toBeHidden()
})
