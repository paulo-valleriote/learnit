import { mkdir, mkdtemp, rm, rename, utimes, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { hermeticEnv } from './hermetico'

// Desatualizado (spec, seção 7): editar, renomear, mover, criar ou excluir Nota marca a Versão; desfazer tira;
// só a data do arquivo não marca. Versão sem hash ou quebrada: "Can't check". Claude Code falso só no build de teste.
test.skip(!!process.env.LEARNIT_EXE, 'o claude falso só existe no build de teste')

const SUBJECT = 'Desat'
const FIRST = '2026-12-01 10.00.md'
const SECOND = '2026-12-01 11.00.md'
const RENAMED = '2026-12-01 11.50.md'
const THIRD = '2026-12-01 12.00.md'

let userData: string
let notes: string
let media: string
let app: ElectronApplication
let page: Page

const OUT = () => join(media, 'output.json')
const CONTROL = () => join(media, 'control.json')
const dir = (subject = SUBJECT) => join(notes, subject)
const noteText = (created: string, body: string) => `---\ncreated: ${created}\n---\n\n${body}\n`
const FIRST_TEXT = noteText('2026-12-01T10:00:00-03:00', 'Primeira nota.')
const SECOND_TEXT = noteText('2026-12-01T11:00:00-03:00', 'Segunda nota.')

const openOrganized = async (subject = SUBJECT) => {
  await page.getByRole('button', { name: subject, exact: true }).click()
  await page.getByRole('button', { name: /^Organized version/ }).click()
}
const outdatedTag = () => page.getByText('Outdated', { exact: true })
const cantCheckTag = () => page.getByText("Can't check", { exact: true })
const band = () => page.getByRole('complementary', { name: 'Outdated' })

test.beforeAll(async () => {
  userData = await mkdtemp(join(tmpdir(), 'learnit-e2e-desat-'))
  notes = await mkdtemp(join(tmpdir(), 'learnit-e2e-desat-notes-'))
  media = await mkdtemp(join(tmpdir(), 'learnit-e2e-desat-media-'))
  await mkdir(dir(), { recursive: true })
  await writeFile(join(dir(), FIRST), FIRST_TEXT)
  await writeFile(join(dir(), SECOND), SECOND_TEXT)
  // Versão de antes da #42 (sem hash) e Versão quebrada: as duas são lidas e marcadas como "Can't check".
  await mkdir(join(dir('Sem hash'), '_generated'), { recursive: true })
  await writeFile(join(dir('Sem hash'), FIRST), FIRST_TEXT)
  await writeFile(
    join(dir('Sem hash'), '_generated', 'Organized version.md'),
    '---\ngenerated: 2026-12-03T10:00:00-03:00\nmodel: claude-sonnet-5-5\nnotes: [{"n":1,"file":"2026-12-01 10.00.md"}]\n---\n\n## Sem hash\n\nVersão de antes da #42.\n\n## Avisos\n\n### 1. Lacuna\n\nFalta.\n',
  )
  await mkdir(join(dir('Quebrada'), '_generated'), { recursive: true })
  await writeFile(join(dir('Quebrada'), FIRST), FIRST_TEXT)
  await writeFile(join(dir('Quebrada'), '_generated', 'Organized version.md'), 'Sem frontmatter.\n')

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

test('editar, desfazer, data do arquivo, renomear, excluir e criar Nota: a marca acompanha', async () => {
  await openOrganized()
  await page.getByRole('button', { name: 'Organize', exact: true }).click()
  await expect(page.getByText('VERSAO DESATUALIZADA')).toBeVisible({ timeout: 60_000 })
  await expect(outdatedTag()).toBeHidden()

  // Editada pela tela: a entrada da lista marca sem trocar de tela (a gravação conta).
  await page.getByRole('button', { name: /^2026-12-01 10\.00/ }).click()
  await page.getByRole('textbox', { name: 'Note text' }).fill('Primeira nota, editada.')
  await expect(outdatedTag()).toBeVisible()
  await openOrganized()
  await expect(band()).toContainText('Edited: 2026-12-01 10.00')

  // Desfeita no disco: o hash volta ao salvo e a marca some.
  await writeFile(join(dir(), FIRST), FIRST_TEXT)
  await openOrganized()
  await expect(outdatedTag()).toBeHidden()
  await expect(band()).toBeHidden()

  // Só a data do arquivo muda: não marca.
  await utimes(join(dir(), FIRST), new Date('2026-12-05T09:00:00Z'), new Date('2026-12-05T09:00:00Z'))
  await openOrganized()
  await expect(outdatedTag()).toBeHidden()

  // Renomeada: o caminho muda, o conteúdo não.
  await rename(join(dir(), SECOND), join(dir(), RENAMED))
  await openOrganized()
  await expect(outdatedTag()).toBeVisible()
  await expect(band()).toContainText('Renamed: 2026-12-01 11.00 → 2026-12-01 11.50')
  await rename(join(dir(), RENAMED), join(dir(), SECOND))
  await openOrganized()
  await expect(outdatedTag()).toBeHidden()

  // Excluída: aparece como removida.
  await rm(join(dir(), SECOND))
  await openOrganized()
  await expect(band()).toContainText('Removed: 2026-12-01 11.00')
  await page.screenshot({ path: test.info().outputPath('desatualizado.png') })
  await writeFile(join(dir(), SECOND), SECOND_TEXT)
  await openOrganized()
  await expect(outdatedTag()).toBeHidden()

  // Criada: aparece como adicionada.
  await writeFile(join(dir(), THIRD), noteText('2026-12-01T12:00:00-03:00', 'Terceira.'))
  await openOrganized()
  await expect(band()).toContainText('Added: 2026-12-01 12.00')
  await rm(join(dir(), THIRD))
  await openOrganized()
  await expect(outdatedTag()).toBeHidden()
})

test('Versão sem hash ou quebrada: "Can\'t check", com o documento e a contagem de Avisos', async () => {
  await openOrganized('Sem hash')
  await expect(page.getByText('Versão de antes da #42.')).toBeVisible()
  await expect(cantCheckTag()).toBeVisible()
  await expect(page.getByRole('complementary', { name: "Can't check" })).toContainText("Can't check whether this version is current")

  await openOrganized('Quebrada')
  await expect(page.getByText('Sem frontmatter.')).toBeVisible()
  await expect(cantCheckTag()).toBeVisible()
})
