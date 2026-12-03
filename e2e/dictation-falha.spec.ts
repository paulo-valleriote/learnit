import { mkdir, mkdtemp, rm, truncate, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { MODEL } from '../src/main/model'
import { wavFromSamples } from '../src/shared/wav'
import { hermeticEnv } from './hermetico'

// Motor falso que responde 500 aos dois primeiros trechos com fala (a fila para e espera a pessoa).
test.skip(!!process.env.LEARNIT_EXE, 'o motor falso só existe no build de teste')

const tone = (ms: number) => new Float32Array((16000 * ms) / 1000).fill(0.3)
const silence = (ms: number) => new Float32Array((16000 * ms) / 1000)

let userData: string
let notes: string
let media: string
let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  userData = await mkdtemp(join(tmpdir(), 'learnit-e2e-falha-'))
  notes = await mkdtemp(join(tmpdir(), 'learnit-e2e-falha-notes-'))
  media = await mkdtemp(join(tmpdir(), 'learnit-e2e-falha-audio-'))
  await mkdir(join(notes, 'Saga'))
  await writeFile(join(userData, 'settings.json'), JSON.stringify({ theme: 'light', folder: notes }))
  await mkdir(join(userData, 'models'))
  await writeFile(join(userData, 'models', MODEL.file), '')
  await truncate(join(userData, 'models', MODEL.file), MODEL.size)
  const audio = join(media, 'speech.wav')
  const all = new Float32Array([...tone(1000), ...silence(3500), ...tone(1000), ...silence(1800)])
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
    env: { ...hermeticEnv(), FAKE_FAILURES: '2', FAKE_LOG_FILE: join(media, 'inference.log') },
  })
  page = await app.firstWindow()
})

test.afterAll(async () => {
  await app?.close()
  for (const folder of [userData, notes, media]) await rm(folder, { recursive: true, force: true, maxRetries: 5 })
})

const text = () => page.getByRole('textbox', { name: 'Note text' })

test('falha do motor: reinicia e repete; depois "Try again" retoma e os trechos seguintes esperam', async () => {
  await page.getByRole('button', { name: 'Saga' }).click()
  await page.getByRole('button', { name: 'Dictate' }).click()

  // Duas falhas seguidas do motor (a repetição já reinicia o motor): a fila para e pergunta.
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('button', { name: 'Discard' })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('engine-failed.png') })
  await expect(text()).toHaveValue('')

  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(text()).toHaveValue(/Trecho 1\./, { timeout: 60_000 })
  await expect(page.getByRole('alert')).toHaveCount(0)
  // Try again não encerra a gravação: o microfone segue aberto e o Stop continua na tela.
  await expect(page.getByRole('button', { name: 'Stop dictation' })).toBeVisible()
  // O microfone falso pode acabar antes: para só se ainda estiver gravando.
  const stop = page.getByRole('button', { name: 'Stop dictation' })
  if (await stop.isVisible()) await stop.click()
})
