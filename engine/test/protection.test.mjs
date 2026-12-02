// Testes de proteção do whisper-server com o patch (spec, seção 6).
// Rodar: ENGINE_SERVER=<whisper-server> ENGINE_MODEL=<modelo> node --test engine/test/protection.test.mjs
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'

assert.ok(process.env.ENGINE_SERVER && process.env.ENGINE_MODEL, 'defina ENGINE_SERVER e ENGINE_MODEL')
const SERVER = path.resolve(process.env.ENGINE_SERVER)
const MODEL = path.resolve(process.env.ENGINE_MODEL)

const MB = 1024 * 1024
const LIMIT = 64 * MB
const GB = 1024 * MB
const MEMORY_SLACK = 64 * MB
const secret = randomBytes(24).toString('hex')
const prefix = `/${secret}`

let engine
let port
let log = ''
const responses = []
const sockets = []

async function freePort() {
  const s = net.createServer().listen(0, '127.0.0.1')
  await once(s, 'listening')
  const { port } = s.address()
  s.close()
  return port
}

before(async () => {
  port = await freePort()
  engine = spawn(SERVER, ['-m', MODEL, '-ng', '--host', '127.0.0.1', '--port', String(port), '--request-path', prefix], {
    cwd: path.dirname(SERVER),
  })
  engine.stdout.on('data', (d) => (log += d))
  engine.stderr.on('data', (d) => (log += d))
  const deadline = Date.now() + 60_000
  for (;;) {
    assert.equal(engine.exitCode, null, `motor saiu\n${log}`)
    try {
      if ((await send('GET', `${prefix}/health`)).status === 200) break
    } catch {}
    assert.ok(Date.now() < deadline, `motor não ficou pronto\n${log}`)
    await sleep(100)
  }
})

after(() => {
  for (const s of sockets) s.destroy()
  engine?.kill()
})

// Cliente HTTP cru: permite mandar só os cabeçalhos e olhar a resposta antes do corpo.
function open() {
  const socket = net.connect(port, '127.0.0.1')
  sockets.push(socket)
  const state = { socket, data: '', closed: false }
  socket.setEncoding('latin1')
  socket.on('data', (d) => (state.data += d))
  socket.on('error', () => {})
  state.done = new Promise((ok) => socket.on('close', () => ((state.closed = true), ok())))
  return state
}

async function response(conn, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs
  while (!/\r\n\r\n/.test(conn.data) && !conn.closed && Date.now() < deadline) await sleep(10)
  const end = conn.data.indexOf('\r\n\r\n')
  const head = end < 0 ? '' : conn.data.slice(0, end)
  const length = Number(/\ncontent-length: *(\d+)/i.exec(head)?.[1] ?? 0)
  while (conn.data.length < end + 4 + length && !conn.closed && Date.now() < deadline) await sleep(10)
  const res = { status: Number(/^HTTP\/1\.1 (\d+)/.exec(head)?.[1] ?? 0), head, body: conn.data.slice(end + 4) }
  responses.push(res)
  return res
}

function headers(method, target, extra = {}) {
  const all = { Host: '127.0.0.1', Origin: 'http://example.com', Connection: 'close', ...extra }
  return `${method} ${target} HTTP/1.1\r\n${Object.entries(all).map(([k, v]) => `${k}: ${v}\r\n`).join('')}\r\n`
}

async function send(method, target, { body, extra = {} } = {}) {
  const conn = open()
  const length = body ? { 'Content-Length': body.length } : {}
  conn.socket.write(headers(method, target, { ...length, ...extra }))
  if (body) conn.socket.write(body)
  const res = await response(conn)
  conn.socket.destroy()
  return res
}

// Manda `total` bytes em blocos de 1 MB e para quando o servidor fecha a conexão.
async function pump(conn, total, { chunked = false } = {}) {
  const block = Buffer.alloc(MB, 'a')
  for (let sent = 0; sent < total && !conn.closed && conn.socket.writable; sent += block.length) {
    const piece = block.subarray(0, Math.min(block.length, total - sent))
    if (chunked) conn.socket.write(`${piece.length.toString(16)}\r\n`)
    let ok = conn.socket.write(piece)
    if (chunked) ok = conn.socket.write('\r\n')
    if (!ok) await Promise.race([once(conn.socket, 'drain').catch(() => {}), conn.done])
  }
  if (chunked && conn.socket.writable) conn.socket.write('0\r\n\r\n')
}

function peakMemory() {
  if (process.platform === 'win32') {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${engine.pid}).PeakWorkingSet64`])
    return Number(String(out).trim())
  }
  return Number(/VmHWM:\s*(\d+) kB/.exec(readFileSync(`/proc/${engine.pid}/status`, 'utf8'))[1]) * 1024
}

const alive = async () => assert.equal((await send('GET', `${prefix}/health`)).status, 200, `motor caiu\n${log}`)

function multipart(size) {
  const boundary = 'limite-do-teste'
  const head = `--${boundary}\r\nContent-Disposition: form-data; name="outro"; filename="a.wav"\r\n\r\n`
  const tail = `\r\n--${boundary}--\r\n`
  const body = Buffer.concat([Buffer.from(head), Buffer.alloc(size - head.length - tail.length, 'a'), Buffer.from(tail)])
  return { body, type: `multipart/form-data; boundary=${boundary}` }
}

test('sem o segredo, toda rota responde 404', async () => {
  const targets = ['/', '/health', '/inference', '/load', '/index.html', secret, `/${secret.slice(1)}/health`, `${prefix}x/health`, prefix]
  for (const target of targets) {
    for (const method of ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      assert.equal((await send(method, target)).status, 404, `${method} ${target}`)
    }
  }
})

test('com o segredo, /health e /inference existem', async () => {
  await alive()
  const { body, type } = multipart(MB)
  const res = await send('POST', `${prefix}/inference`, { body, extra: { 'Content-Type': type } })
  assert.equal(res.status, 400)
})

test('/load não existe nem com o segredo', async () => {
  const body = Buffer.from('x=1')
  for (const method of ['GET', 'POST', 'OPTIONS']) {
    assert.equal((await send(method, `${prefix}/load`, { body })).status, 404, method)
  }
  await alive()
})

test('sem o segredo, recusa antes de ler o corpo', async () => {
  for (const extra of [{ 'Content-Length': GB }, { 'Content-Length': GB, Expect: '100-continue' }, { 'Transfer-Encoding': 'chunked' }]) {
    const conn = open()
    conn.socket.write(headers('POST', '/inference', extra))
    const res = await response(conn, 5_000) // nenhum byte do corpo foi enviado
    assert.equal(res.status, 404, JSON.stringify(extra))
    conn.socket.destroy()
  }
})

test('1 GB sem o segredo não aumenta a memória de forma relevante', async () => {
  const before = peakMemory()
  const cases = [
    [headers('POST', '/inference', { 'Content-Length': GB }), {}],
    [headers('POST', '/inference', { 'Transfer-Encoding': 'chunked' }), { chunked: true }],
    ['POST /', {}], // linha de pedido sem fim
    ['POST /inference HTTP/1.1\r\nX-A: ', {}], // cabeçalho sem fim
  ]
  for (const [start, options] of cases) {
    const conn = open()
    conn.socket.write(start)
    await pump(conn, GB, options)
    conn.socket.destroy()
    await alive()
  }
  const grown = peakMemory() - before
  assert.ok(grown < MEMORY_SLACK, `pico de memória cresceu ${Math.round(grown / MB)} MB`)
})

test('envio acima de 64 MB é recusado', async () => {
  const { body, type } = multipart(LIMIT + 1)
  const res = await send('POST', `${prefix}/inference`, { body, extra: { 'Content-Type': type } })
  assert.equal(res.status, 413)
  await alive()
})

test('envio de 64 MB é aceito', async () => {
  const { body, type } = multipart(LIMIT)
  const res = await send('POST', `${prefix}/inference`, { body, extra: { 'Content-Type': type } })
  assert.equal(res.status, 400) // chegou à rota, que reclama da falta do campo "file"
})

for (const [name, extra, chunked] of [
  ['chunked', { 'Transfer-Encoding': 'chunked' }, true],
  ['sem Content-Length', {}, false],
]) {
  test(`envio ${name} acima do limite é recusado sem ser guardado`, async () => {
    const before = peakMemory()
    const conn = open()
    conn.socket.write(headers('POST', `${prefix}/inference`, { 'Content-Type': 'application/octet-stream', ...extra }))
    await pump(conn, 512 * MB, { chunked })
    conn.socket.end()
    await Promise.race([conn.done, sleep(20_000)])
    conn.socket.destroy()
    await alive()
    const grown = peakMemory() - before
    // Até o limite pode ser guardado; a folga cobre o crescimento do buffer.
    assert.ok(grown < 3 * LIMIT, `pico de memória cresceu ${Math.round(grown / MB)} MB`)
  })
}

test('nenhuma resposta tem cabeçalho de CORS', async () => {
  for (const method of ['GET', 'OPTIONS']) {
    for (const route of ['/', '/health', '/inference']) await send(method, `${prefix}${route}`)
  }
  assert.ok(responses.some((r) => r.status === 200))
  for (const res of responses) assert.doesNotMatch(res.head, /access-control-/i)
})

test('o segredo não aparece na saída do motor', () => {
  assert.ok(!log.includes(secret))
})

test('sem --request-path, o motor não sobe', async () => {
  const bare = spawn(SERVER, ['-m', MODEL, '-ng', '--port', String(await freePort())], { cwd: path.dirname(SERVER) })
  const exit = await Promise.race([once(bare, 'exit'), sleep(20_000, null)])
  bare.kill()
  assert.ok(exit, 'continuou rodando')
  assert.notEqual(exit[0], 0)
})
