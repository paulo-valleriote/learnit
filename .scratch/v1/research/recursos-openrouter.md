# Recursos do OpenRouter para um app desktop sem backend (BYOK)

Data da pesquisa: 2026-11-30. Fontes: documentação oficial em openrouter.ai, buscadas via WebFetch/WebSearch. Nenhuma conta foi criada e nenhuma chave de API foi usada.

Legenda: **[verificado]** = lido na documentação oficial nesta pesquisa; **[não verificado]** = não confirmado ou obtido de resposta inconsistente.

## 1. Autenticação

### Colar a chave (mais simples)
- O usuário cria a chave em openrouter.ai/keys e cola no app. Guardar no cofre do SO (Keychain, Credential Manager ou libsecret), nunca em localStorage ou em arquivo de texto. **[verificado como boa prática; a documentação de auth reforça manter a chave fora de logs e URLs]**

### OAuth PKCE
- Passo 1: o app gera `code_verifier` e calcula `code_challenge` = base64url(SHA-256(verifier)). Abre o navegador em:
  `https://openrouter.ai/auth?callback_url=<URL>&code_challenge=<CHALLENGE>&code_challenge_method=S256`
  `code_challenge` e `code_challenge_method` são obrigatórios. O verifier nunca vai na URL. **[verificado]**
- Passo 2: após autorizar, o OpenRouter redireciona para `callback_url` com `?code=...`. **[verificado]**
- Passo 3: troca por chave com `POST https://openrouter.ai/api/v1/auth/keys` com JSON `{code, code_verifier, code_challenge_method: "S256"}`. A resposta traz `key`. **[verificado]**
- Redirecionamento em app desktop: o app sobe um servidor local em `http://localhost:<porta>/callback` (qualquer porta, segundo a doc). Apps localhost não aparecem em rankings ou marketplace. **[verificado]**
- Sem navegador (SSH, container): omitir `callback_url`. A página mostra um código para o usuário colar no app. O código é de uso único e expira em 10 minutos. **[verificado]**
- Parâmetros opcionais: `key_label`, `workspace_id`, `required_workspace_id`, `limit`, `expiration`, `state`. **[verificado]**
- Erros do fluxo: 400 (método de challenge incompatível), 403 (código inválido ou expirado), 405 (método HTTP errado). **[verificado]**
- Observação: a chave devolvida é da conta do usuário e gasta créditos dele. **[verificado]**

## 2. Saída estruturada
- Chat Completions: `response_format: {type: "json_schema", json_schema: {name, strict, schema}}`. **[verificado]**
- Responses API: `text.format` com `type`, `name`, `strict`, `schema` no mesmo nível. **[verificado]**
- `strict: true` pede enforcement ao provedor; a garantia varia por provedor e pode limitar recursos do JSON Schema. **[verificado]**
- Suporte é por endpoint, não por modelo. Filtrar com `supported_parameters=structured_outputs`, ou usar `require_parameters: true` para rotear só para endpoints compatíveis. **[verificado]**
- Modo `json_object`: não encontrado na documentação lida. **[não verificado]**
- Recomendação: validar o JSON no app (ex.: Zod ou Ajv) mesmo com `strict`, e ter um reparo/nova tentativa.

## 3. Streaming
- `stream: true` na requisição. Erros podem chegar com HTTP 200, dentro do corpo ou como evento SSE; por isso o app precisa checar `error` mesmo em 200. **[verificado]**

## 4. Limites de contexto
- A doc de modelos lida (api/v1/models) mostrou `max_input_tokens` e `max_tokens` para poucos modelos (ex.: Claude Haiku 5.5 e Sonnet 5.5 com 1.000.000 de entrada e 128.000 de saída). **[não verificado]**: essa resposta veio de um resumo automático e contém ids que não consegui confirmar; não usar sem checar o JSON bruto.
- Para notas de estudo e slides, na prática basta contexto de dezenas de milhares de tokens; o limite real costuma ser custo, não janela. **[análise própria]**

## 5. Preços de modelos (português, notas e slides)
- **Não consegui obter preços verificados.** Tentativas: api/v1/models (sem campo de preço na resposta resumida), página de busca de modelos (sem preços). Os ids e preços de Gemini Flash, Claude Haiku, GPT mini e DeepSeek não foram confirmados. **[não verificado]**
- Como obter: baixar `https://openrouter.ai/api/v1/models` diretamente (não via resumo) e ler `pricing.prompt` e `pricing.completion` (USD por token) e `context_length` de cada id. Repetir no dia do lançamento, pois preços mudam.
- Candidatos típicos para esta tarefa (a confirmar na lista acima): um modelo "flash/mini" barato para gerar slides em JSON, e um modelo maior para organizar notas. Ambos com bom português e suporte a `structured_outputs`.

## 6. Estimativa de custo antes e depois da chamada
- Antes: não há endpoint oficial de pré-cálculo verificado. Estimar localmente: tokens de entrada (contagem aproximada, ex.: caracteres/4 para português, com margem) × `pricing.prompt` + `max_tokens` × `pricing.completion`. **[análise própria; a conversão caracteres/token é estimativa]**
- Depois: o campo de custo volta na resposta com usage (`cost`) se solicitado pela opção de usage accounting. **[parcialmente verificado: a doc de accounting existe; o nome exato do parâmetro para pedir custo não foi confirmado]**
- Depois, por id: `GET /api/v1/generation?id=<id>` devolve `total_cost` (USD), `usage`, `upstream_inference_cost` e `cache_discount`. **[verificado em resumo de busca; a página completa de referência não foi aberta]**

## 7. Privacidade e retenção
- `data_collection`: `"allow"` (padrão) ou `"deny"`. Com `deny`, roteia só para provedores que não armazenam dados de usuário. **[verificado]**
- `zdr` (booleano): restringe a endpoints Zero Data Retention. Quando `true`, endpoints de "Safety Retention" também podem entrar, salvo se a conta ou um guardrail exigir ZDR puro. **[verificado]**
- Configuração de conta em openrouter.ai/settings/privacy: filtro de política de dados por conta, ZDR por grupo de modelos (Anthropic, OpenAI, Google e outros), e permissão para Safety Retention. **[verificado]**
- Regra de combinação: o `zdr` por requisição vale como OR com a conta e os guardrails; a requisição não consegue desligar o que a conta impõe. **[verificado]**
- Logs: o endpoint de conteúdo (`GET /api/v1/generation/content`) só devolve texto se o registro de entrada/saída estava ligado na chamada. **[verificado em resumo]**
- Recomendação para o app: enviar `data_collection: "deny"` e `zdr: true` por padrão, com aviso ao usuário se o modelo escolhido não tiver endpoint ZDR.

## 8. Erros a tratar
Formato: `{ "error": { "code": number, "message": string, "metadata"?: {...} } }`. **[verificado]**

| Código | Significado | Ação no app |
|---|---|---|
| 400 | Parâmetros inválidos ou ausentes | Mostrar erro; não repetir |
| 401 | Chave inválida, expirada ou desativada | Pedir nova chave |
| 402 | Sem créditos | Avisar; não repetir sem ação do usuário |
| 403 | Proibido: permissão, guardrail, moderação ou limite de orçamento | Mostrar motivo (`metadata.reasons`, `limit_usd`, `resets_at`) |
| 408 | Timeout | Repetir com backoff |
| 429 | Limite de taxa | Repetir após `Retry-After` |
| 502 | Modelo fora do ar ou resposta inválida | Trocar de modelo ou repetir |
| 503 | Nenhum provedor atende ao roteamento | Relaxar preferências de roteamento ou repetir |
| 200 com `error` | Erro durante a geração (stream) | Tratar como erro; ver `metadata.error_type` |

- Tipos de erro (`error_type`): `rate_limit_exceeded`, `provider_overloaded`, `provider_unavailable`, `timeout`, `authentication`, `payment_required`, entre outros. **[verificado]**
- Erros 500 vêm com mensagem genérica. **[verificado]**
- Moderação (403): `metadata.flagged_input` com até 100 caracteres. **[verificado]**

## Recomendação
1. Autenticação: oferecer **OAuth PKCE com localhost** como caminho principal (com fallback de colar a chave e o modo de código para ambientes sem navegador). Guardar a chave no cofre do SO.
2. Saída: `response_format` com `json_schema` e `strict: true`, `require_parameters: true`, mais validação local.
3. Privacidade padrão: `data_collection: "deny"` e `zdr: true`.
4. Custo: estimar antes pelos preços lidos do JSON bruto de `api/v1/models`; registrar `total_cost` pelo `GET /api/v1/generation` após cada chamada.
5. Modelo: escolher após baixar a lista de preços oficial no dia da implementação; **nenhum modelo foi recomendado por preço nesta pesquisa**, porque os preços não foram verificados.
6. Pendências: confirmar preços e ids no JSON bruto; confirmar o parâmetro de usage accounting na página de referência; confirmar `json_object`.

## Fontes
- Auth OAuth PKCE: https://openrouter.ai/docs/guides/overview/auth/oauth (lida nesta pesquisa; sem data na página)
- Erros: https://openrouter.ai/docs/api-reference/errors (lida)
- Saída estruturada: https://openrouter.ai/docs/guides/features/structured-outputs (lida)
- Privacidade e roteamento: https://openrouter.ai/docs/guides/routing/provider-selection (lida) e https://openrouter.ai/settings/privacy (citada pela doc)
- Geração e custo: https://openrouter.ai/docs/api/api-reference/generations/get-generation (citada por busca, não aberta)
- Catálogo de modelos: https://openrouter.ai/api/v1/models (lido, mas resposta inconsistente; não usada para preços)
- Páginas que retornaram 404 nesta data: https://openrouter.ai/docs/api-reference/usage-accounting e https://openrouter.ai/docs/guides/administration/privacy
