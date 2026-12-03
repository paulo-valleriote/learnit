// Claude Code falso para os testes: responde `--version`, `auth status` e a geração (`-p`) conforme as variáveis.
// FAKE_CLAUDE_VERSION (texto de `--version`; `crash` sai com erro; `hang` deixa a saída aberta), FAKE_CLAUDE_AUTH (`yes`, `no` ou `garbage`).
// Geração: FAKE_CLAUDE_OUTPUT (arquivo com a saída estruturada; ausente = erro), FAKE_CLAUDE_OVERAGE (`yes` marca uso extra),
// FAKE_CLAUDE_ARGS_FILE e FAKE_CLAUDE_INPUT_FILE gravam os argumentos e o que chegou pela entrada padrão.
// O e-mail é um valor de teste: o app nunca pode mostrá-lo nem guardá-lo.
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

const args = process.argv.slice(2)
const version = process.env.FAKE_CLAUDE_VERSION ?? '2.1.335'

if (args.includes('-p')) {
  let input = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (chunk) => (input += chunk))
  process.stdin.on('end', () => {
    if (process.env.FAKE_CLAUDE_ARGS_FILE) writeFileSync(process.env.FAKE_CLAUDE_ARGS_FILE, JSON.stringify(args))
    if (process.env.FAKE_CLAUDE_INPUT_FILE) writeFileSync(process.env.FAKE_CLAUDE_INPUT_FILE, input)
    const rate = {
      type: 'rate_limit_event',
      rate_limit_info: {
        status: 'allowed',
        isUsingOverage: process.env.FAKE_CLAUDE_OVERAGE === 'yes',
        unifiedWindows: { five_hour: { utilization: 0.12 }, seven_day: { utilization: 0.03 } },
      },
    }
    process.stdout.write(JSON.stringify({ type: 'system', subtype: 'init' }) + '\n')
    process.stdout.write(JSON.stringify(rate) + '\n')
    if (!process.env.FAKE_CLAUDE_OUTPUT) {
      process.stdout.write(JSON.stringify({ type: 'result', is_error: true, result: 'Not logged in' }) + '\n')
      process.exit(1)
    }
    const structured = JSON.parse(readFileSync(process.env.FAKE_CLAUDE_OUTPUT, 'utf8'))
    process.stdout.write(JSON.stringify({ type: 'result', is_error: false, structured_output: structured }) + '\n')
  })
} else if (args[0] === '--version' && version === 'hang') {
  // Sai, mas um neto herda a saída e a mantém aberta por um tempo: o prazo do app é que tem de valer.
  spawn(process.execPath, ['-e', 'setTimeout(() => {}, 3000)'], { stdio: ['ignore', 'inherit', 'ignore'] }).unref()
} else if (args[0] === '--version') {
  if (version === 'crash') process.exit(1)
  process.stdout.write(`${version} (Claude Code)\n`)
} else if (args[0] === 'auth' && args[1] === 'status') {
  const auth = process.env.FAKE_CLAUDE_AUTH ?? 'yes'
  if (auth === 'garbage') process.stdout.write('não é json\n')
  else if (auth === 'no') {
    process.stdout.write(JSON.stringify({ loggedIn: false }) + '\n')
    process.exit(1)
  } else process.stdout.write(JSON.stringify({ loggedIn: true, email: 'pessoa@exemplo.invalid', orgName: 'Teste' }) + '\n')
} else {
  process.exit(2)
}
