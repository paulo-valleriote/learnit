# Claude Code pela assinatura: fatos e testes (2026-12-01)

Apoio ao ticket [IA pela assinatura do Claude](https://github.com/paulo-valleriote/learnit/issues/18). Páginas sem data de atualização visível.

## Documentação oficial

- [Termos](https://code.claude.com/docs/en/legal-and-compliance):
  - "Developers building products or services [...] should use API key authentication"; terceiros não podem oferecer login do claude.ai, rotear requisições por credenciais de planos dos usuários nem coletar ou intermediar credenciais.
  - "Nor does it prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription".
  - "preinstalling or running Claude Code in your products or services" exige os Commercial Terms: binário sem modificação, sem remover ou restringir métodos de autenticação, uso cobrado direto do usuário. Pode-se dizer em texto que o produto roda Claude Code, sem usar nomes ou logos no nome do produto nem sugerir parceria.
- [Headless](https://code.claude.com/docs/en/headless): `--bare` "will become the default for `-p` in a future release" e não lê OAuth nem o keychain. Saída 0 no sucesso, diferente de 0 na falha. Há eventos `system/api_retry` com a categoria do erro.
- [Autenticação](https://code.claude.com/docs/en/authentication): no `-p`, provedores de nuvem, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_API_KEY`, `apiKeyHelper`, `CLAUDE_CODE_OAUTH_TOKEN` e perfis passam na frente do login da assinatura.
- [CLI](https://code.claude.com/docs/en/cli-reference): `claude auth status` sai com 0 se logado e 1 se não.
- [Instalação](https://code.claude.com/docs/en/setup): Windows 10 1809+ nativo, Git for Windows opcional; instalação nativa (atualiza sozinha), WinGet (não atualiza) ou npm. O caminho `%USERPROFILE%\.local\bin\claude.exe` é inferido dos comandos de desinstalação; o do WinGet e o do npm não são documentados. O plano Free não inclui Claude Code.
- [Dados](https://code.claude.com/docs/en/data-usage): em planos de consumidor, o treinamento depende do ajuste do usuário em <https://claude.ai/settings/data-privacy-controls>; retenção de 5 anos se permitido, 30 dias se não. Retenção zero não é oferecida a eles.
- [Erros](https://code.claude.com/docs/en/errors) (lida em parte, trechos extraídos por modelo): o Claude Code repete falhas transitórias até 10 vezes; a mensagem de limite traz o horário de renovação. A saída do `-p` com limite esgotado não está documentada.

## Testes locais

Claude Code 2.1.333 no WSL (não no Windows), Haiku 5.5, `-p --output-format stream-json --verbose --json-schema`, em pasta temporária vazia, sem variáveis `ANTHROPIC_*`. Uma execução por combinação.

- Com `--safe-mode --strict-mcp-config --tools "" --no-session-persistence`: só a ferramenta `StructuredOutput`, sem MCP, mas o evento `init` ainda listou plugins, skills e slash commands do usuário.
- Somando `--setting-sources "" --disable-slash-commands`: sem skills, slash commands ou plugins do usuário; restaram plugins embutidos (`cc-plugin-*`) e a lista de agentes. O login continuou valendo.
- Nos dois casos o modelo relatou receber e-mail da conta, ambiente (pasta, sistema, instruções do próprio Claude Code) e data, mesmo com `--system-prompt`. No primeiro, também a preferência de idioma.
- Sem login (`CLAUDE_CONFIG_DIR` vazio): saída 1, `result` com `is_error: true`, `terminal_reason: "api_error"`, texto `Not logged in · Please run /login`; `auth status` respondeu `loggedIn: false` com saída 1.
- `auth status` logado traz `authMethod`, `apiProvider` e `subscriptionType`.
- Evento `rate_limit_event` (não visto na documentação lida): `status`, `resetsAt`, `isUsingOverage`, `overageStatus` e `unifiedWindows.five_hour` / `seven_day` com `utilization` e `resetsAt`.
- O Claude Code não foi encontrado no Windows do autor (`where claude`, `.local\bin`, npm e WinGet).

Não testado: Windows, limite esgotado, key de API.
