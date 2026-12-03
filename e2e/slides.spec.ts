import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { hermeticEnv } from './hermetico'

// Slides (spec, seção 9): gerar, ver as miniaturas, SVG hostil na geração e na leitura, só o slide inválido é refeito,
// Lixeira com "Try again", slides.json ilegível e desatualizado. Claude Code falso só no build de teste.
test.skip(!!process.env.LEARNIT_EXE, 'o claude falso só existe no build de teste')

let userData: string
let notes: string
let media: string
let app: ElectronApplication
let page: Page

const SAGA = 'Saga'
const FIRST = '2026-11-30 14.32.md'
const SECOND = '2026-12-01 10.00.md'
const OUT = () => join(media, 'output.json')
const REDO = () => join(media, 'redo.json')
const CONTROL = () => join(media, 'control.json')
const CALLS = () => join(media, 'calls.txt')
const TRASH_FLAG = () => join(media, 'trash-fail.flag')
// Diálogo de salvar do PDF, substituído no build de teste: o arquivo traz o caminho (vazio = desistir).
const SAVE_TO = () => join(media, 'save-pdf.txt')
const PDF_OUT = () => join(media, 'slides.pdf')
// Páginas de um PDF do Chromium: um `/Type /Page` por página (não conta `/Pages`).
const pdfPages = (bytes: Buffer) => bytes.toString('latin1').match(/\/Type\s*\/Page(?!s)/g)?.length ?? 0
const SLIDES = () => join(notes, SAGA, '_generated', 'Slides')
const SVG_OK =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#f3f6fc"/>' +
  '<text x="64" y="120" font-size="40" fill="#1b2541">Passo 1 → Passo 2</text></svg>'
const SVG_HOSTIL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><script>alert(1)</script></svg>'

const slidesOutput = (diagram: string) => ({
  idioma: 'pt-BR',
  recusa: '',
  slides: [
    { tipo: 'capa', titulo: 'Saga', texto: 'Compensação', itens: [], svg: '', fontes: [1, 2] },
    {
      tipo: 'topicos',
      titulo: 'Compensação',
      texto: '',
      itens: ['Compensa em vez de travar.', 'Desfaz passos já feitos.'],
      svg: '',
      fontes: [1, 2],
    },
    { tipo: 'diagrama', titulo: 'Fluxo', texto: '', itens: [], svg: diagram, fontes: [2] },
    { tipo: 'revisao', titulo: 'O que desfaz um passo?', texto: 'A compensação.', itens: [], svg: '', fontes: [2] },
  ],
  avisos: [{ tipo: 'lacuna', notas: [2] }],
})

const setControl = (value: Record<string, unknown> = {}) =>
  writeFile(CONTROL(), JSON.stringify({ output: OUT(), output_redo: REDO(), calls: CALLS(), ...value }))
const calls = async () => (await readFile(CALLS(), 'utf8').catch(() => '')).split('\n').filter(Boolean).length
const slidesButton = () => page.getByRole('button', { name: /^(Generate slides|Generate again|Generating…)$/ })

test.beforeAll(async () => {
  userData = await mkdtemp(join(tmpdir(), 'learnit-e2e-slides-'))
  notes = await mkdtemp(join(tmpdir(), 'learnit-e2e-slides-notes-'))
  media = await mkdtemp(join(tmpdir(), 'learnit-e2e-slides-media-'))
  await mkdir(join(notes, SAGA))
  await writeFile(join(notes, SAGA, FIRST), '---\ncreated: 2026-11-30T14:32:00-03:00\n---\n\nCompensa em vez de travar.')
  await writeFile(join(notes, SAGA, SECOND), '---\ncreated: 2026-12-01T10:00:00-03:00\n---\n\nSaga usa compensação para desfazer passos.')
  await writeFile(join(userData, 'settings.json'), JSON.stringify({ theme: 'light', folder: notes }))
  await writeFile(OUT(), JSON.stringify(slidesOutput(SVG_OK)))
  // Repetição de um diagrama: também inválida, para ver o "Invalid slide" depois de duas tentativas.
  await writeFile(REDO(), JSON.stringify({ svg: SVG_HOSTIL }))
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
      LEARNIT_SAVE_PDF_FILE: SAVE_TO(),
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

test('Slides: aviso de privacidade, miniaturas com fontes e lista de Avisos', async () => {
  await page.getByRole('button', { name: 'Saga' }).click()
  await page.getByRole('button', { name: 'Slides', exact: true }).click()
  await page.getByRole('button', { name: 'Generate slides', exact: true }).click()
  const privacy = page.getByRole('dialog', { name: 'Send notes to Anthropic?' })
  await expect(privacy).toContainText('2 Notes of Saga')
  await privacy.getByRole('button', { name: 'Send to Claude' }).click()

  await expect(slidesButton()).toHaveText('Generate again', { timeout: 60_000 })
  await expect(page.getByRole('img', { name: 'Slide 1: Saga' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Slide 3: Fluxo' })).toBeVisible()
  await expect(page.getByText('Generated with claude-sonnet-5-5 in')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Flags' })).toBeVisible()
  await expect(page.getByText('Gap')).toBeVisible()
  // SVG só como imagem: nenhum <svg> inline na tela.
  await expect(page.locator('section.slides svg')).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath('slides-miniaturas.png') })

  // Disco: um .svg por slide e slides.json com as Notas, as fontes e os Avisos.
  const files = (await readdir(SLIDES())).sort()
  expect(files).toEqual(['01.svg', '02.svg', '03.svg', '04.svg', 'slides.json'])
  const json = JSON.parse(await readFile(join(SLIDES(), 'slides.json'), 'utf8'))
  expect(json.model).toBe('claude-sonnet-5-5')
  expect(json.notes.map((note: { file: string }) => note.file)).toEqual([FIRST, SECOND])
  expect(json.slides[3]).toMatchObject({ revisao: true, file: '04.svg' })
})

test('SVG hostil na geração: o slide vira "Invalid slide", só ele é refeito (até 2 vezes) e nada inline', async () => {
  await writeFile(OUT(), JSON.stringify(slidesOutput(SVG_HOSTIL)))
  const before = await calls()
  await page.getByRole('button', { name: 'Generate again', exact: true }).click()
  // Uma chamada do conjunto e duas repetições do diagrama. O botão ainda diz "Generate again" logo após o clique,
  // então a espera é pelas chamadas e pelo resultado na tela, não pelo texto dele.
  await expect.poll(async () => (await calls()) - before, { timeout: 60_000 }).toBe(3)
  await expect(page.getByText('Invalid slide', { exact: true })).toBeVisible({ timeout: 60_000 })
  await expect(slidesButton()).toHaveText('Generate again')
  await expect(page.getByRole('img', { name: 'Slide 1: Saga' })).toBeVisible()
  await expect(page.locator('section.slides svg')).toHaveCount(0)
  // Só o diagrama perde o arquivo; os outros slides seguem com o seu.
  expect((await readdir(SLIDES())).sort()).toEqual(['01.svg', '02.svg', '04.svg', 'slides.json'])
  await page.screenshot({ path: test.info().outputPath('slides-invalido.png') })
  await writeFile(OUT(), JSON.stringify(slidesOutput(SVG_OK)))
})

test('SVG editado por fora com conteúdo hostil é recusado na leitura', async () => {
  await writeFile(
    join(SLIDES(), '01.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" onload="x()"><image href="https://exemplo.invalid/a.png"/></svg>',
  )
  await page.getByRole('button', { name: 'Organized version', exact: false }).click()
  await page.getByRole('button', { name: 'Slides', exact: true }).click()
  await expect(page.getByText('Invalid slide').first()).toBeVisible()
  await expect(page.getByRole('img', { name: 'Slide 1: Saga' })).toHaveCount(0)
})

test('slides.json sumido: ilegível, com "Generate again"', async () => {
  await rm(join(SLIDES(), 'slides.json'))
  await page.getByRole('button', { name: 'Organized version', exact: false }).click()
  await page.getByRole('button', { name: 'Slides', exact: true }).click()
  await expect(page.getByText("These slides can't be read.")).toBeVisible()
  await expect(page.getByRole('button', { name: 'Generate again', exact: true })).toBeVisible()
  await setControl()
})

test('Lixeira falha: a nova fica pendente e "Try again" salva sem gerar de novo', async () => {
  await writeFile(OUT(), JSON.stringify(slidesOutput(SVG_OK)))
  await writeFile(TRASH_FLAG(), '')
  const before = await calls()
  await slidesButton().click()
  await expect(page.getByRole('alert').filter({ hasText: 'Recycle Bin' })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible()
  await rm(TRASH_FLAG())
  await page.getByRole('button', { name: 'Try again', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toHaveCount(0)
  expect(await calls()).toBe(before + 1)
  await expect(page.getByRole('img', { name: 'Slide 1: Saga' })).toBeVisible()
})

test('nota editada depois da geração: Outdated com o que mudou', async () => {
  await writeFile(join(notes, SAGA, SECOND), '---\ncreated: 2026-12-01T10:00:00-03:00\n---\n\nSaga usa compensação e outra coisa.')
  await page.getByRole('button', { name: 'Organized version', exact: false }).click()
  await page.getByRole('button', { name: 'Slides', exact: true }).click()
  await expect(page.getByRole('complementary', { name: 'Outdated' })).toContainText('Edited: 2026-12-01 10.00')
})

test('apresentar: setas e espaço avançam, clique avança, Esc sai', async () => {
  await page.getByRole('button', { name: 'Organized version', exact: false }).click()
  await page.getByRole('button', { name: 'Slides', exact: true }).click()
  await page.getByRole('button', { name: 'Present', exact: true }).click()
  const show = page.getByRole('dialog', { name: 'Slideshow' })
  // Capa, tópicos, diagrama e a revisão em duas páginas: pergunta, depois pergunta com resposta.
  await expect(show.getByRole('img')).toHaveAttribute('alt', 'Slide 1 of 5')
  await page.keyboard.press('ArrowRight')
  await expect(show.getByRole('img')).toHaveAttribute('alt', 'Slide 2 of 5')
  await page.keyboard.press('Space')
  await expect(show.getByRole('img')).toHaveAttribute('alt', 'Slide 3 of 5')
  await show.click()
  await expect(show.getByRole('img')).toHaveAttribute('alt', 'Slide 4 of 5')
  await page.screenshot({ path: test.info().outputPath('slides-apresentacao-revisao.png') })
  await page.keyboard.press('ArrowLeft')
  await expect(show.getByRole('img')).toHaveAttribute('alt', 'Slide 3 of 5')
  // Tela cheia de verdade, e Ctrl+D (atalho do app) não dispara enquanto a apresentação está aberta.
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true)
  await page.keyboard.press('Control+d')
  await expect(show.getByRole('img')).toHaveAttribute('alt', 'Slide 3 of 5')
  await page.keyboard.press('Escape')
  await expect(show).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(false)

  // Sair da tela cheia por fora (o sistema) também fecha a apresentação.
  await page.getByRole('button', { name: 'Present', exact: true }).click()
  await expect(show).toBeVisible()
  await page.evaluate(() => document.exitFullscreen())
  await expect(show).toHaveCount(0)
})

test('exportar PDF: revisão em duas páginas, com o diálogo de salvar (cancelar não grava)', async () => {
  await writeFile(SAVE_TO(), '')
  await page.getByRole('button', { name: 'Export PDF', exact: true }).click()
  await expect(page.getByRole('status')).toHaveCount(0)
  await expect(readFile(PDF_OUT())).rejects.toThrow()

  await writeFile(SAVE_TO(), PDF_OUT())
  await page.getByRole('button', { name: 'Export PDF', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('PDF saved.', { timeout: 60_000 })
  const pdf = await readFile(PDF_OUT())
  expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-')
  expect(pdfPages(pdf)).toBe(5)
  // Sem sobras: nem parcial ao lado do destino, nem pasta temporária.
  expect((await readdir(media)).filter((name) => name.endsWith('.partial'))).toEqual([])
  expect((await readdir(tmpdir())).filter((name) => name.startsWith('learnit-pdf-'))).toEqual([])
  // Cópia para conferir o PDF à mão: fica na pasta de saída deste teste.
  await copyFile(PDF_OUT(), test.info().outputPath('slides-cinco-paginas.pdf'))
})

test('slide inválido: aviso antes de exportar, pulado na apresentação e no PDF', async () => {
  await writeFile(join(SLIDES(), '03.svg'), SVG_HOSTIL)
  await page.getByRole('button', { name: 'Organized version', exact: false }).click()
  await page.getByRole('button', { name: 'Slides', exact: true }).click()
  await expect(page.getByRole('note')).toHaveText('1 Invalid slide will be skipped in the presentation and the PDF.')
  await page.getByRole('button', { name: 'Present', exact: true }).click()
  const show = page.getByRole('dialog', { name: 'Slideshow' })
  await expect(show.getByRole('img')).toHaveAttribute('alt', 'Slide 1 of 4')
  await page.keyboard.press('Escape')
  await expect(show).toHaveCount(0)

  await writeFile(SAVE_TO(), PDF_OUT())
  await page.getByRole('button', { name: 'Export PDF', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('PDF saved.', { timeout: 60_000 })
  expect(pdfPages(await readFile(PDF_OUT()))).toBe(4)
  await copyFile(PDF_OUT(), test.info().outputPath('slides-sem-invalido.pdf'))
})
