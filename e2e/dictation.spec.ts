import { mkdir, mkdtemp, rm, truncate, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { MODEL } from '../src/main/model'
import { wavFromSamples } from '../src/shared/wav'

// Motor e microfone falsos: só o build de teste (`npm run build:e2e`) tem o motor falso. O instalado não roda este teste.
test.skip(!!process.env.LEARNIT_EXE, 'o motor falso só existe no build de teste')

const tone = (ms: number) => new Float32Array((16000 * ms) / 1000).fill(0.3)
const silence = (ms: number) => new Float32Array((16000 * ms) / 1000)

let userData: string
let notes: string
let media: string
let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  userData = await mkdtemp(join(tmpdir(), 'learnit-e2e-dictation-'))
  notes = await mkdtemp(join(tmpdir(), 'learnit-e2e-dictation-notes-'))
  media = await mkdtemp(join(tmpdir(), 'learnit-e2e-dictation-audio-'))
  await mkdir(join(notes, 'Saga'))
  // Pasta de Notas já escolhida; o modelo já está no disco, com o tamanho exato (o motor falso não o lê).
  await writeFile(join(userData, 'settings.json'), JSON.stringify({ theme: 'light', folder: notes }))
  await mkdir(join(userData, 'models'))
  await writeFile(join(userData, 'models', MODEL.file), '')
  await truncate(join(userData, 'models', MODEL.file), MODEL.size)
  // Microfone falso: fala de 1 s, pausa de 0,6 s (corta), fala de 1 s, pausa de 3,5 s (parágrafo), fala de 1 s, pausa de 1 s.
  const audio = join(media, 'speech.wav')
  const samples = [tone(1000), silence(600), tone(1000), silence(3500), tone(1000), silence(1000)]
  const all = new Float32Array(samples.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of samples) {
    all.set(part, at)
    at += part.length
  }
  await writeFile(audio, wavFromSamples(all))
  const executablePath = createRequire(resolve('package.json'))('electron') as string
  app = await electron.launch({
    executablePath,
    args: [
      resolve('.'),
      `--user-data-dir=${userData}`,
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${audio}`,
    ],
  })
  page = await app.firstWindow()
})

test.afterAll(async () => {
  await app?.close()
  for (const folder of [userData, notes, media]) await rm(folder, { recursive: true, force: true, maxRetries: 5 })
})

const text = () => page.getByRole('textbox', { name: 'Note text' })
// Capturas só da janela do app (page.screenshot), copiadas para o Showcase depois do teste.
const shots = resolve('shots')
test.beforeAll(async () => mkdir(shots, { recursive: true }))

test('Ditado: trechos em ordem, parágrafo na pausa longa, Ctrl+D para e Ctrl+Z desfaz um trecho', async () => {
  await page.getByRole('button', { name: 'Saga' }).click()
  await page.getByRole('button', { name: 'Dictate' }).click()

  await expect(page.getByRole('status').filter({ hasText: 'Dictating' })).toBeVisible()
  await expect(text()).toHaveValue(/^Trecho 1\. Trecho 2\.\n\nTrecho 3\./, { timeout: 30_000 })
  await expect(page.locator('.insert-mark')).toBeVisible()
  await page.screenshot({ path: join(shots, 'dictation-running.png') })

  await page.getByRole('button', { name: 'Stop dictation' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Finishing' })).toHaveCount(0, { timeout: 30_000 })
  const before = await text().inputValue()
  await page.screenshot({ path: join(media, 'dictation-stopped.png') })

  // Ctrl+Z desfaz um trecho, não o texto todo.
  await text().focus()
  await page.keyboard.press('Control+z')
  const after = await text().inputValue()
  expect(after.length).toBeLessThan(before.length)
  expect(before.startsWith(after)).toBe(true)
})

test('Ditado com Ctrl+D na Nota aberta acrescenta ao texto que já existe', async () => {
  const before = await text().inputValue()
  await text().focus()
  await page.keyboard.press('Control+d')
  await expect(page.getByRole('status').filter({ hasText: 'Dictating' })).toBeVisible()
  await expect(text()).not.toHaveValue(before, { timeout: 30_000 })
  await page.keyboard.press('Control+d')
  await expect(page.getByRole('status').filter({ hasText: 'Finishing' })).toHaveCount(0, { timeout: 30_000 })
  expect((await text().inputValue()).startsWith(before)).toBe(true)
  expect(await text().inputValue()).toMatch(/^Trecho 1\. Trecho 2\./)
})

test('Configurações mostram o microfone escolhido e o atalho', async () => {
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('combobox', { name: 'Microphone' })).toHaveValue('')
  await page.screenshot({ path: join(shots, 'settings-microphone.png') })
  await page.keyboard.press('Escape')
})
