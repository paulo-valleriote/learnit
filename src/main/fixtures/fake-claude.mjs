// Claude Code falso para os testes: responde `--version`, `auth status` e a geração (`-p`).
// `--version`: FAKE_CLAUDE_VERSION (texto; `crash` sai com erro; `hang` deixa a saída aberta). `auth status`: FAKE_CLAUDE_AUTH (`yes`, `no`, `garbage`).
// Geração: cada opção vem de FAKE_CLAUDE_CONTROL (arquivo JSON, lido a cada chamada, para trocar de cenário sem reiniciar o app)
// ou da variável FAKE_CLAUDE_<NOME> em maiúsculas. Opções: output (arquivo com a saída estruturada; ausente = erro), overage (`yes`),
// args_file e input_file (gravam os argumentos e a entrada padrão), calls (arquivo a que cada chamada acrescenta uma linha),
// delay_ms (atrasa a resposta), hang (caminho: nunca responde e um neto fica rodando, com o pid dele gravado ali),
// broken_flag (arquivo: a chamada vem sem saída estruturada e apaga o arquivo), limit (segundos Unix: limite esgotado até lá),
// output_redo (arquivo: saída da repetição de um slide, quando o schema é só `svg`).
// O e-mail é um valor de teste: o app nunca pode mostrá-lo nem guardá-lo.
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const args = process.argv.slice(2)
const version = process.env.FAKE_CLAUDE_VERSION ?? '2.1.335'
const control = process.env.FAKE_CLAUDE_CONTROL && existsSync(process.env.FAKE_CLAUDE_CONTROL)
  ? JSON.parse(readFileSync(process.env.FAKE_CLAUDE_CONTROL, 'utf8'))
  : {}
const opt = (name) => control[name] ?? process.env[`FAKE_CLAUDE_${name.toUpperCase()}`]

if (args.includes('-p')) {
  let input = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (chunk) => (input += chunk))
  process.stdin.on('end', () => {
    if (opt('args_file')) writeFileSync(opt('args_file'), JSON.stringify(args))
    if (opt('input_file')) writeFileSync(opt('input_file'), input)
    if (opt('calls')) appendFileSync(opt('calls'), 'call\n')
    if (opt('hang')) {
      // O neto herda a saída (como o claude faz com os processos que começa) e nunca termina sozinho.
      const grandchild = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' })
      writeFileSync(opt('hang'), String(grandchild.pid))
      return
    }
    const answer = () => {
      process.stdout.write(JSON.stringify({ type: 'system', subtype: 'init' }) + '\n')
      if (opt('limit')) {
        const limited = { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: Number(opt('limit')) } }
        process.stdout.write(JSON.stringify(limited) + '\n')
        process.stdout.write(JSON.stringify({ type: 'result', is_error: true, result: 'limit' }) + '\n')
        process.exit(1)
      }
      const rate = {
        type: 'rate_limit_event',
        rate_limit_info: {
          status: 'allowed',
          isUsingOverage: opt('overage') === 'yes',
          unifiedWindows: { five_hour: { utilization: 0.12 }, seven_day: { utilization: 0.03 } },
        },
      }
      process.stdout.write(JSON.stringify(rate) + '\n')
      if (!opt('output')) {
        process.stdout.write(JSON.stringify({ type: 'result', is_error: true, result: 'Not logged in' }) + '\n')
        process.exit(1)
      }
      if (opt('broken_flag') && existsSync(opt('broken_flag'))) {
        rmSync(opt('broken_flag'))
        process.stdout.write(JSON.stringify({ type: 'result', is_error: false, result: 'texto solto' }) + '\n')
        return
      }
      // Repetição de um slide (schema só com `svg`) lê `output_redo`, se houver; o resto lê `output`.
      const schema = args[args.indexOf('--json-schema') + 1] ?? ''
      const file = !schema.includes('"slides"') && opt('output_redo') ? opt('output_redo') : opt('output')
      const structured = JSON.parse(readFileSync(file, 'utf8'))
      process.stdout.write(JSON.stringify({ type: 'result', is_error: false, structured_output: structured }) + '\n')
    }
    const delay = Number(opt('delay_ms') ?? 0)
    if (delay > 0) setTimeout(answer, delay)
    else answer()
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
