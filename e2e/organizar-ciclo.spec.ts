import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { hermeticEnv } from './hermetico'

// Ciclo de vida da geração (spec, seção 7): cancelar, fechar, excluir, Lixeira, repetição, limite e bloqueios.
// Claude Code falso só no build de teste; o cenário de cada chamada vem de um arquivo de controle, lido a cada vez.
test.skip(!!process.env.LEARNIT_EXE, 'o claude falso só existe no build de teste')

let userData: string
let notes: string
let media: string
let app: ElectronApplication
let page: Page

const SAGA = 'Saga'
const OUT = () => join(media, 'output.json')
const CONTROL = () => join(media, 'control.json')
const CALLS = () => join(media, 'calls.txt')
const PID = (name: string) => join(media, `${name}.pid`)
const TRASH_FLAG = () => join(media, 'trash-fail.flag')
const BROKEN_FLAG = () => join(media, 'broken.flag')

const setControl = (value: Record<string, unknown> = {}) =>
  writeFile(CONTROL(), JSON.stringify({ output: OUT(), calls: CALLS(), ...value }))
const version = (marker: string, extra: Record<string, unknown> = {}) =>
  writeFile(
    OUT(),
    JSON.stringify({
      idioma: 'pt-BR',
      recusa: '',
      secoes: [{ titulo: 'Saga', markdown: `Saga compensa em vez de travar. ${marker}`, fontes: [1, 2] }],
      avisos: [],
      ...extra,
    }),
  )
const calls = async () => (await readFile(CALLS(), 'utf8').catch(() => '')).split('\n').filter(Boolean).length
const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
const grandchildOf = async (name: string) => {
  await expect.poll(() => existsSync(PID(name))).toBe(true)
  return Number(await readFile(PID(name), 'utf8'))
}
const status = () => page.getByRole('status')
const organizeButton = () => page.getByRole('button', { name: /^(Organize|Organize again|Organizing…)$/ })

test.beforeAll(async () => {
  userData = await mkdtemp(join(tmpdir(), 'learnit-e2e-ciclo-'))
  notes = await mkdtemp(join(tmpdir(), 'learnit-e2e-ciclo-notes-'))
  media = await mkdtemp(join(tmpdir(), 'learnit-e2e-ciclo-media-'))
  await mkdir(join(notes, SAGA, '_generated', '.tmp-sobra'), { recursive: true })
  await writeFile(join(notes, SAGA, '2026-11-30 14.32.md'), '---\ncreated: 2026-11-30T14:32:00-03:00\n---\n\nCompensa em vez de travar.')
  await writeFile(join(notes, SAGA, '2026-12-01 10.00.md'), '---\ncreated: 2026-12-01T10:00:00-03:00\n---\n\nSaga usa compensação para desfazer passos.')
  await mkdir(join(notes, 'Descartavel'))
  await writeFile(join(notes, 'Descartavel', '2026-12-01 11.00.md'), '---\ncreated: 2026-12-01T11:00:00-03:00\n---\n\nOutro assunto.')
  await mkdir(join(notes, 'Excluir'))
  await writeFile(join(notes, 'Excluir', '2026-12-01 12.00.md'), '---\ncreated: 2026-12-01T12:00:00-03:00\n---\n\nVai sumir.')
  await mkdir(join(notes, 'Grande'))
  await writeFile(join(notes, 'Grande', '2026-12-01 13.00.md'), 'palavra '.repeat(12001))
  await mkdir(join(notes, 'Ruim'))
  await writeFile(join(notes, 'Ruim', 'Quebrada.md'), Buffer.from([0xff, 0xfe, 0x00, 0x41]))
  // Queda entre a Lixeira e a troca: sem arquivo final, a saída completa que sobrou vira a Versão na abertura.
  await mkdir(join(notes, 'Queda', '_generated', '.tmp-queda'), { recursive: true })
  await writeFile(join(notes, 'Queda', '2026-12-01 14.00.md'), '---\ncreated: 2026-12-01T14:00:00-03:00\n---\n\nQueda.')
  await writeFile(
    join(notes, 'Queda', '_generated', '.tmp-queda', 'Organized version.md'),
    '---\ngenerated: 2026-12-03T10:00:00-03:00\nmodel: claude-sonnet-5-5\nnotes: [{"n":1,"file":"2026-12-01 14.00.md","hash":"sha256:x"}]\n---\n\n## Queda\n\nVersão RECUPERADA.\n\n## Avisos\n\nNo flags.\n',
  )
  await writeFile(join(userData, 'settings.json'), JSON.stringify({ theme: 'light', folder: notes, organizeConsent: true }))
  await version('VERSAO 1')
  await setControl()

  const executablePath = createRequire(resolve('package.json'))('electron') as string
  app = await electron.launch({
    executablePath,
    args: [resolve('.'), `--user-data-dir=${userData}`],
    env: {
      ...hermeticEnv(),
      LEARNIT_FAKE_CLAUDE: '1',
      FAKE_CLAUDE_CONTROL: CONTROL(),
      LEARNIT_TRASH_FAIL_FLAG: TRASH_FLAG(),
    },
  })
  page = await app.firstWindow()
  // A tela do runner do CI é estreita e limita a janela: a largura vem do viewport, não do tamanho da tela.
  await page.setViewportSize({ width: 1280, height: 800 })
})

test.afterAll(async () => {
  await app?.close().catch(() => {})
  for (const folder of [userData, notes, media]) await rm(folder, { recursive: true, force: true, maxRetries: 5 })
})

const openOrganized = async (subject: string) => {
  await page.getByRole('button', { name: subject, exact: true }).click()
  // O nome inclui "Outdated" quando a Versão está desatualizada.
  await page.getByRole('button', { name: /^Organized version/ }).click()
}

test('sobras da geração anterior somem na abertura', async () => {
  await openOrganized(SAGA)
  await expect(page.getByText('Not organized yet.')).toBeVisible()
  expect(existsSync(join(notes, SAGA, '_generated', '.tmp-sobra'))).toBe(false)
})

test('queda com a saída completa: a Versão é recuperada na abertura', async () => {
  await openOrganized('Queda')
  await expect(page.getByText('Versão RECUPERADA.')).toBeVisible()
  expect(existsSync(join(notes, 'Queda', '_generated', '.tmp-queda'))).toBe(false)
})

test('gera a Versão organizada e mostra o documento', async () => {
  await openOrganized(SAGA)
  await organizeButton().click()
  await expect(page.getByRole('button', { name: 'Organize again' })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText('VERSAO 1')).toBeVisible()
  expect(await calls()).toBe(1)
})

test('cancelar pela barra: nada é gravado e o claude, com o neto, morre', async () => {
  await version('VERSAO CANCELADA')
  await setControl({ hang: PID('cancelar') })
  await organizeButton().click()
  await expect(status().filter({ hasText: 'Organizing Saga' })).toBeVisible()
  const grandchild = await grandchildOf('cancelar')
  await page.locator('.bottom-bar').getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Cancelled. Nothing was saved.' })).toBeVisible()
  await expect(status().filter({ hasText: 'Organizing Saga' })).toBeHidden()
  await expect.poll(() => alive(grandchild), { timeout: 15_000 }).toBe(false)
  await expect(page.getByText('VERSAO 1')).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('organizar-cancelado.png') })
})

test('a geração segue na navegação; a barra volta para a Versão organizada', async () => {
  await version('VERSAO 2')
  await setControl({ delay_ms: 3000 })
  await organizeButton().click()
  await page.getByRole('button', { name: 'Descartavel', exact: true }).click()
  await expect(status().filter({ hasText: 'Organizing Saga' })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('organizar-barra.png') })
  await page.locator('.bottom-bar').getByRole('button', { name: 'Back to Organized version' }).click()
  await expect(page.getByRole('button', { name: 'Organizing…' })).toBeDisabled()
  await expect(page.getByText('VERSAO 2')).toBeVisible({ timeout: 60_000 })
  await expect(status().filter({ hasText: 'Organizing Saga' })).toBeHidden()
})

test('Lixeira falha: a anterior fica, a nova espera, e "Try again" salva sem gerar de novo', async () => {
  await version('VERSAO 3')
  await setControl()
  await writeFile(TRASH_FLAG(), '')
  const before = await calls()
  await organizeButton().click()
  await expect(page.getByRole('alert').filter({ hasText: 'Recycle Bin' })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('button', { name: 'Organize again' })).toBeDisabled()
  await expect(page.getByText('VERSAO 2')).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('organizar-lixeira.png') })

  // Versão de Saga esperando: outro Assunto não gera, e diz por quê.
  await openOrganized('Excluir')
  await expect(page.getByRole('button', { name: 'Organize', exact: true })).toBeDisabled()
  await expect(page.getByRole('alert').filter({ hasText: 'The new version of "Saga" is ready' })).toBeVisible()
  await openOrganized(SAGA)

  await rm(TRASH_FLAG())
  await page.getByRole('button', { name: 'Try again', exact: true }).click()
  await expect(page.getByText('VERSAO 3')).toBeVisible()
  expect(await calls()).toBe(before + 1)
})

test('resposta quebrada repete uma vez e então sai', async () => {
  await version('VERSAO 4')
  await writeFile(BROKEN_FLAG(), '')
  await setControl({ broken_flag: BROKEN_FLAG() })
  const before = await calls()
  await organizeButton().click()
  await expect(page.getByText('VERSAO 4')).toBeVisible({ timeout: 60_000 })
  expect(await calls()).toBe(before + 2)
})

test('limite de uso esgotado: diz quando renova, sem repetir', async () => {
  await setControl({ limit: Math.floor(Date.now() / 1000) + 3600 })
  const before = await calls()
  await organizeButton().click()
  await expect(page.getByRole('alert').filter({ hasText: "usage limit is reached" })).toBeVisible({ timeout: 60_000 })
  expect(await calls()).toBe(before + 1)
  await setControl()
})

test('recusa parcial: a Versão sai com a parte omitida e o motivo', async () => {
  await openOrganized('Descartavel')
  // Descartavel tem uma Nota só: a fonte 2 seria fora do intervalo (a checagem recusa).
  await version('VERSAO PARCIAL', { recusa: 'trecho fora da política', secoes: [{ titulo: 'Outro', markdown: 'Outro assunto.', fontes: [1] }] })
  await organizeButton().click()
  await expect(page.getByText('Part omitted by content policy: trecho fora da política')).toBeVisible({ timeout: 60_000 })
  await version('VERSAO 1')
})

test('recusa total: nada é gravado, a Versão anterior fica e o motivo aparece', async () => {
  await openOrganized('Descartavel')
  await version('VERSAO ANTES DA RECUSA', { secoes: [{ titulo: 'Outro', markdown: 'VERSAO ANTES DA RECUSA.', fontes: [1] }] })
  await organizeButton().click()
  await expect(page.getByText('VERSAO ANTES DA RECUSA')).toBeVisible({ timeout: 60_000 })
  await version('VERSAO RECUSADA', { recusa: 'pedido fora da política', secoes: [], avisos: [] })
  await organizeButton().click()
  await expect(page.getByRole('alert').filter({ hasText: 'Not organized: pedido fora da política' })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText('VERSAO ANTES DA RECUSA')).toBeVisible()
  await expect(page.getByText('VERSAO RECUSADA')).toHaveCount(0)
  await version('VERSAO 1')
})

test('bloqueios: palavras acima de 12.000 e Nota ilegível, com o motivo', async () => {
  await openOrganized('Grande')
  await expect(page.getByRole('alert').filter({ hasText: '12,001 words' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Organize', exact: true })).toBeDisabled()
  await page.screenshot({ path: test.info().outputPath('organizar-bloqueio.png') })

  await openOrganized('Ruim')
  await expect(page.getByRole('alert').filter({ hasText: 'cannot be read' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Organize', exact: true })).toBeDisabled()
})

test('excluir o Assunto durante a geração: para, não grava e o claude morre', async () => {
  await setControl({ hang: PID('excluir') })
  await openOrganized('Excluir')
  await organizeButton().click()
  await expect(status().filter({ hasText: 'Organizing Excluir' })).toBeVisible()
  const grandchild = await grandchildOf('excluir')
  await page.getByRole('button', { name: 'Delete subject' }).click()
  await expect(page.getByRole('dialog').getByText('Organizing this subject stops, and nothing is saved.')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(status().filter({ hasText: 'Organizing Excluir' })).toBeHidden()
  await expect.poll(() => alive(grandchild), { timeout: 15_000 }).toBe(false)
  expect(existsSync(join(notes, 'Excluir', '_generated', 'Organized version.md'))).toBe(false)
  await setControl()
})

test('fechar durante a geração pergunta, e confirmar mata o claude e fecha', async () => {
  await setControl({ hang: PID('fechar') })
  await openOrganized(SAGA)
  await organizeButton().click()
  await expect(status().filter({ hasText: 'Organizing Saga' })).toBeVisible()
  const grandchild = await grandchildOf('fechar')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close())
  await expect(page.getByRole('dialog', { name: 'Close while organizing?' })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('organizar-fechar.png') })
  await page.getByRole('dialog').getByRole('button', { name: 'Close and stop' }).click()
  await expect.poll(() => alive(grandchild), { timeout: 15_000 }).toBe(false)
  await app.close().catch(() => {})
})
