# Avaliação das gerações: Versão organizada e Slides

Script à mão, fora do CI (spec, seção 12). Use ao mudar o prompt, o modelo, o schema ou a versão testada do Claude Code.
Roda fora do Windows também (WSL): acha o `claude` no PATH, como o app faz.

    npm run avaliacao -- --falso avaliacao/falso --plano   # mostra as chamadas (mínimo e máximo) e a estimativa, sem chamar nada
    npm run avaliacao -- --falso avaliacao/falso           # ensaio com o claude falso (não gasta)
    npm run avaliacao -- --real                            # rodada real: chama o claude da pessoa
    npm run avaliacao -- --real --caso contradicao-pt,slides-pendencia-en   # subconjunto
    npm run avaliacao -- --real --pasta avaliacao/locais   # inclui casos locais (ignorados pelo git)

- `--falso <pasta>` lê `organizada.json` e `slides.json` da pasta: a resposta de cada tipo de caso.
- Mostra antes o total de chamadas, o mínimo (uma por execução) e o máximo, que conta as repetições de Slides
  (o conjunto, 2 vezes, e cada diagrama, até 2 vezes: 26 por execução). Pede confirmação (`--sim` pula).
- Para se a resposta indicar uso extra ou limite; nada mais é chamado.
- Cada caso roda 3 vezes; reprova em qualquer uma. Organizar: schema, trecho não literal, idioma, tempo (5 min),
  limite de Avisos, falha plantada perdida, invenção (texto proibido), recusa indevida ou falta de recusa (fronteira).
  Slides: o mesmo, sem trecho, com tempo de 4 min e diagrama que continua inválido depois das repetições.
  Diagrama recuperado por repetição só é anotado.
- Casos em `casos/` são sintéticos e versionados. `"geracao": "slides"` marca os de Slides (sem o campo, é Organizar).
  Casos reais ficam em `locais/` (ignorada pelo git).
- Slides passa pelas mesmas funções do app (`produceSlides`, `buildSlides`): para cada execução de Slides, a pasta
  de resultados tem `slides.json` e os `.svg` para ler o visual no navegador.
- Resultados completos (com texto das Notas) vão para `resultados/` (ignorada). O resumo (`resumo.json`) só tem
  ids, critérios e tempos. Leitura de invenção e de visual é à mão.
- Usa a conta de Claude Code da pessoa; se houver variável de API no ambiente, o script não roda com `--real`.
