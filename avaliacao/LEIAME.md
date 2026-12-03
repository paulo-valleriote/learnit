# Avaliação da Versão organizada

Script à mão, fora do CI (spec, seção 12). Use ao mudar o prompt, o modelo, o schema ou a versão testada do Claude Code.

    npm run avaliacao -- --falso avaliacao/falso/resposta.json --plano   # mostra as chamadas e a estimativa, sem chamar nada
    npm run avaliacao -- --falso avaliacao/falso/resposta.json           # ensaio com o claude falso (não gasta)
    npm run avaliacao -- --real                                          # rodada real: chama o claude da pessoa
    npm run avaliacao -- --real --caso contradicao-pt,fronteira-bloqueada  # subconjunto
    npm run avaliacao -- --real --pasta avaliacao/locais                 # inclui casos locais (ignorados pelo git)

- Mostra o total de chamadas e pede confirmação (`--sim` pula). Para se a resposta indicar uso extra ou limite.
- Cada caso roda 3 vezes; reprova em qualquer uma. Critérios: schema, trecho não literal, idioma, tempo (5 min),
  limite de Avisos, falha plantada perdida, invenção (texto proibido), recusa indevida ou falta de recusa (fronteira).
- Casos em `casos/` são sintéticos e escritos para o teste. Casos reais ficam em `locais/` (ignorada pelo git).
- Resultados completos (com texto das Notas) vão para `resultados/` (ignorada). O resumo (`resumo.json`) só tem
  ids, critérios e tempos. Leitura de invenção e de visual é à mão.
- Usa a conta de Claude Code da pessoa; se houver variável de API no ambiente, o script não roda com `--real`.
