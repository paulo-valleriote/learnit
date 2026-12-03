// Claude Code falso para os testes de detecção: responde `--version` e `auth status` conforme as variáveis.
// FAKE_CLAUDE_VERSION (texto de `--version`; `crash` sai com erro), FAKE_CLAUDE_AUTH (`yes`, `no` ou `garbage`).
// O e-mail é um valor de teste: o app nunca pode mostrá-lo nem guardá-lo.
const args = process.argv.slice(2)
const version = process.env.FAKE_CLAUDE_VERSION ?? '2.1.335'

if (args[0] === '--version') {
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
