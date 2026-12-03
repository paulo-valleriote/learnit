// Motor falso para testes: fala a mesma linha de comando e a mesma porta com segredo do whisper-server
// com o patch (spec, seção 6). Nunca vai para o instalador: só os testes e o Playwright o executam.
// Variáveis: FAKE_ARGS_FILE (grava os argumentos), FAKE_LOG_FILE (uma linha por pedido de inferência),
// FAKE_FAILURES (quantos pedidos de inferência respondem 500), FAKE_BOOT_MS (atraso até o /health).
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'

const args = process.argv.slice(2)
const flag = (name) => {
  const at = args.indexOf(name)
  return at < 0 ? undefined : args[at + 1]
}
const prefix = flag('--request-path')
const port = Number(flag('--port'))
if (!prefix || !port) process.exit(1)

if (process.env.FAKE_ARGS_FILE) writeFileSync(process.env.FAKE_ARGS_FILE, JSON.stringify(args))
const bootUntil = Date.now() + Number(process.env.FAKE_BOOT_MS ?? 0)
let spoken = 0

// Lê o bloco "data" do WAV dentro do multipart e vê se há algum byte diferente de zero.
function hasSpeech(body) {
  // "form-data" também tem "data": a busca começa depois de "WAVE", que só o WAV tem.
  const wave = body.indexOf('WAVE')
  if (wave < 0) return false
  const at = body.indexOf('data', wave)
  if (at < 0) return false
  const pcm = body.subarray(at + 8, at + 8 + body.readUInt32LE(at + 4))
  return pcm.some((byte) => byte !== 0)
}

const server = createServer(async (req, res) => {
  if (!req.url?.startsWith(`${prefix}/`)) {
    res.writeHead(404).end()
    return
  }
  const route = req.url.slice(prefix.length)
  if (req.method === 'GET' && route === '/health') {
    if (Date.now() < bootUntil) return res.writeHead(503).end()
    return res.writeHead(200, { 'content-type': 'application/json' }).end('{"status":"ok"}')
  }
  if (req.method === 'POST' && route === '/inference') {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    const speech = hasSpeech(body)
    // Falhas só para trecho com fala, nos primeiros FAKE_FAILURES: o registro compartilhado sobrevive a reinícios.
    const log = process.env.FAKE_LOG_FILE
    const before = log && existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter((line) => line === 'speech').length : 0
    if (log) appendFileSync(log, `${speech ? 'speech' : 'silent'}\n`)
    if (speech && before < Number(process.env.FAKE_FAILURES ?? 0)) return res.writeHead(500).end()
    const text = speech ? `Trecho ${++spoken}.` : ''
    return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ text }))
  }
  res.writeHead(404).end()
})

server.listen(port, '127.0.0.1')
