import { mkdir, mkdtemp, readdir, readFile, rm, truncate, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { MODEL } from '../src/main/model'
import { wavFromSamples } from '../src/shared/wav'
import { hermeticEnv } from './hermetico'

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
  // Microfone falso: fala de 1 s, pausa de 1,8 s (corta), fala de 1 s, pausa de 3,5 s (parágrafo), fala de 1 s, pausa de 1,8 s (corta).
  const audio = join(media, 'speech.wav')
  const samples = [tone(1000), silence(1800), tone(1000), silence(3500), tone(1000), silence(1800)]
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
    env: hermeticEnv(),
  })
  page = await app.firstWindow()
})

test.afterAll(async () => {
  await app?.close()
  for (const folder of [userData, notes, media]) await rm(folder, { recursive: true, force: true, maxRetries: 5 })
})

const text = () => page.getByRole('textbox', { name: 'Note text' })
// Capturas só da janela do app (page.screenshot), copiadas para o Showcase depois do teste.

test('Ditado: trechos em ordem, parágrafo na pausa longa, Ctrl+D para e Ctrl+Z desfaz um trecho', async () => {
  test.setTimeout(90_000)
  await page.getByRole('button', { name: 'Saga' }).click()
  await page.getByRole('button', { name: 'Dictate' }).click()

  await expect(page.getByRole('status').filter({ hasText: 'Dictating' })).toBeVisible()
  // Num runner lento a captura pode começar depois do 1º trecho do áudio falso (que se repete a cada 3 trechos), então
  // o teste não presume a posição do primeiro parágrafo: espera dois e confere que entre eles há exatamente 3 trechos.
  await expect.poll(async () => (await text().inputValue()).split('\n\n').length, { timeout: 45_000 }).toBeGreaterThanOrEqual(3)
  const paragraphs = (await text().inputValue()).split('\n\n').map((paragraph) => paragraph.match(/Trecho \d+\./g) ?? [])
  expect(paragraphs[1]).toHaveLength(3)
  expect(paragraphs[0]!.length).toBeLessThanOrEqual(3)
  const pieces = paragraphs.flat()
  expect(pieces).toEqual(pieces.map((_, index) => `Trecho ${index + 1}.`))
  await expect(page.locator('.insert-mark')).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('dictation-running.png') })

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
  expect(await text().inputValue()).toMatch(/^Trecho 1\.\s+Trecho 2\./)
})

test('Configurações mostram o microfone escolhido e o atalho', async () => {
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('combobox', { name: 'Microphone' })).toHaveValue('')
  await expect(page.getByRole('slider', { name: /Microphone gain/ })).toHaveValue('6')
  await page.getByRole('button', { name: 'Test microphone' }).click()
  await expect(page.getByText(/Level -?\d+ dBFS/)).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('settings-microphone.png') })
  await page.keyboard.press('Escape')
})

// Microfone de teste: guarda a captura para o teste derrubá-la como se o USB tivesse saído.
const keepMicrophone = () =>
  page.evaluate(() => {
    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    const kept: MediaStream[] = []
    ;(window as unknown as { __mics: MediaStream[] }).__mics = kept
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await getUserMedia(constraints)
      kept.push(stream)
      return stream
    }
  })
const dropMicrophone = () =>
  page.evaluate(() => {
    const kept = (window as unknown as { __mics: MediaStream[] }).__mics
    kept.at(-1)!.getAudioTracks().forEach((track) => track.dispatchEvent(new Event('ended')))
  })
const dictating = () => page.getByRole('status').filter({ hasText: 'Dictating' })
const notesIn = async (subject: string) => {
  const files = await readdir(join(notes, subject))
  return Promise.all(files.map(async (file) => readFile(join(notes, subject, file), 'utf8')))
}

test('microfone cai no meio: para, mantém o que foi captado e avisa', async () => {
  await keepMicrophone()
  await page.getByRole('button', { name: 'Saga', exact: true }).click()
  await page.getByRole('button', { name: '+ Note' }).click()
  await page.getByRole('button', { name: 'Dictate' }).click()
  await expect(text()).toHaveValue(/Trecho \d+\./, { timeout: 30_000 })
  await dropMicrophone()

  await expect(page.getByRole('status').filter({ hasText: 'microphone was disconnected' })).toBeVisible()
  await expect(dictating()).toHaveCount(0)
  await expect(text()).toHaveValue(/Trecho \d+\./)
  await page.screenshot({ path: test.info().outputPath('microphone-dropped.png') })
})

test('trocar de Nota no meio do Ditado: o texto que chega depois entra no fim da Nota de origem', async () => {
  await page.getByRole('button', { name: 'Saga', exact: true }).click()
  await expect(text()).toBeVisible()
  const origin = await text().inputValue()
  await page.getByRole('button', { name: 'Dictate' }).click()
  await expect(dictating()).toBeVisible()
  await page.getByRole('button', { name: '+ Note' }).click()
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(/^\d{4}-\d\d-\d\d /)
  await expect(dictating()).toBeVisible()
  // O microfone falso leva ~1,5 s para fechar o primeiro trecho: espera ele passar pelo motor antes de parar.
  await page.waitForTimeout(3000)
  await page.getByRole('button', { name: 'Stop dictation' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Finishing' })).toHaveCount(0, { timeout: 30_000 })

  // A Nota de origem ficou para trás: o texto ditado entrou no arquivo dela, depois do que já tinha.
  // O arquivo tem frontmatter: o texto de origem aparece e o ditado chegado depois vem em seguida.
  const grown = (body: string) => {
    const at = body.indexOf(origin)
    return at >= 0 && body.slice(at + origin.length).trim().length > 0
  }
  await expect.poll(async () => (await notesIn('Saga')).some(grown)).toBe(true)
})

test('Lixeira falha ao apagar: nada se apaga e o Ditado segue com o texto', async () => {
  await app.evaluate(({ shell }) => {
    shell.trashItem = async () => {
      throw new Error('no recycle bin')
    }
  })
  await page.getByRole('button', { name: '+ Note' }).click()
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(/^\d{4}-\d\d-\d\d /)
  await page.getByRole('button', { name: 'Dictate' }).click()
  await expect(text()).toHaveValue(/Trecho \d+\./, { timeout: 30_000 })
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('nothing was deleted')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click()
  // O Ditado não parou: continua gravando e o texto já ditado segue na Nota.
  await expect(dictating()).toBeVisible()
  await expect(text()).toHaveValue(/Trecho \d+\./)
  await page.getByRole('button', { name: 'Stop dictation' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Finishing' })).toHaveCount(0, { timeout: 30_000 })
})

test('apagar a Nota que recebe o Ditado para o microfone, descarta o pendente e avisa na confirmação', async () => {
  await page.getByRole('button', { name: 'Saga', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeVisible()
  const previous = await page.getByRole('textbox', { name: 'Title' }).inputValue()
  await page.getByRole('button', { name: '+ Note' }).click()
  // O título anterior também é uma data: espera o da Nota nova.
  await expect(page.getByRole('textbox', { name: 'Title' })).not.toHaveValue(previous)
  const before = (await readdir(join(notes, 'Saga'))).length
  const deleted = await page.getByRole('textbox', { name: 'Title' }).inputValue()
  // A Lixeira de verdade é do Windows; o teste só remove o arquivo.
  await app.evaluate(({ shell }) => {
    const { rm } = process.getBuiltinModule('node:fs/promises')
    shell.trashItem = (path) => rm(path, { recursive: true })
  })
  await page.getByRole('button', { name: 'Dictate' }).click()
  await expect(text()).toHaveValue(/Trecho \d+\./, { timeout: 30_000 })
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Dictation in progress stops')
  await page.screenshot({ path: test.info().outputPath('delete-while-dictating.png') })
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await expect(dictating()).toHaveCount(0)
  // Sai a Nota apagada; a vizinha abre no lugar dela.
  await expect(page.getByRole('textbox', { name: 'Title' })).not.toHaveValue(deleted)
  expect(await readdir(join(notes, 'Saga'))).toHaveLength(before - 1)
})

// Último teste do arquivo: fechar com o Ditado em curso pergunta; "Wait" espera o fim e fecha sozinho com o texto gravado.
test('fechar durante o Ditado pergunta; "Wait" espera o fim, grava e fecha', async () => {
  await page.getByRole('button', { name: 'Saga', exact: true }).click()
  await page.getByRole('button', { name: '+ Note' }).click()
  await page.getByRole('button', { name: 'Dictate' }).click()
  await expect(text()).toHaveValue(/Trecho \d+\./, { timeout: 30_000 })
  const closed = app.waitForEvent('close')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close())
  await expect(page.getByRole('dialog')).toContainText('Dictation is still running')
  await page.screenshot({ path: test.info().outputPath('close-while-dictating.png') })
  await page.getByRole('dialog').getByRole('button', { name: 'Wait' }).click()
  await expect(dictating()).toBeVisible()
  await page.getByRole('button', { name: 'Stop dictation' }).click()
  await closed
  expect((await notesIn('Saga')).some((body) => /Trecho \d+\./.test(body))).toBe(true)
})
