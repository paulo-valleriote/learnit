# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Pessoa que estuda sozinha e registra o que aprende por escrita ou voz para revisar depois: concurso, certificação, idioma ou um assunto novo. Usa o app no próprio computador, com Windows 11 x64. O trabalho dela é guardar as anotações e revisá-las sem depender de conta, nuvem ou assinatura.

## Product Purpose

App desktop gratuito para escrever ou ditar Notas de estudo, guardadas numa pasta do computador da pessoa. Duas ações de IA são opcionais: Organizar (uma Versão organizada das Notas de um Assunto) e gerar Slides de revisão. Escrever, ditar e ler funcionam sem IA.

Sucesso é a pessoa registrar o que estuda sem depender de nada externo, usar a IA quando quiser e receber material gerado só a partir das Notas originais, que a IA nunca altera.

## Positioning

As Notas são arquivos `.md` numa pasta escolhida pela pessoa; o app não tem banco nem catálogo próprio. O ditado roda localmente, em português, e o áudio não sai da máquina. A IA é o Claude Code que a pessoa já instalou, com a conta dela. O app não tem conta, login, backend nem telemetria.

Um produto que guarda as Notas no próprio serviço, ou que exige conta para usar a IA, não pode copiar isso sem mudar o que promete.

## Operating Context

- Windows 11 x64. Windows 10 não é garantido; ARM64 não é suportado.
- Notas numa pasta raiz (sugerida: `Documents\learn it`). Pastas sincronizadas são aceitas. Excluir manda para a Lixeira.
- Ditado usa o microfone padrão do Windows. O modelo de transcrição (cerca de 514 MB) é baixado no primeiro uso, depois de confirmação.
- IA: Claude Code instalado e conectado pela própria pessoa. Sem ele, o app funciona sem as ações de IA.
- Distribuição só pelo GitHub Releases, com instalador sem assinatura de código; o SmartScreen pode avisar. O autor revisa e publica cada rascunho à mão.

## Capabilities and Constraints

- Assunto é uma pasta; Nota é um `.md` cujo nome é o título. O frontmatter guarda só `created`.
- Interface e README em inglês (en-US), datas em en-US. Notas e textos gerados pela IA seguem o idioma predominante das Notas.
- Ditado só em português, sem comandos de voz nem lista de termos.
- Organizar: até 12.000 palavras e 5 minutos; acima do limite, o botão fica bloqueado. Slides: até 5.000 palavras, 17 slides e 4 minutos.
- Modelo de IA único: `claude-sonnet-5-5`. Na v1 não há escolha de modelo nem de provedor.
- Notas e transcrição não são filtradas. A IA recusa só o conteúdo barrado: material sexualmente explícito e instruções operacionais para produzir, comprar ou vender produtos ilícitos ou cometer crimes. O assunto em si é permitido.
- Conteúdo gerado nunca é executado: SVG só é exibido como imagem, com lista de permissões e CSP restrita.
- O uso do Claude Code dentro de um app não foi confirmado pela Anthropic. O app pode parar de funcionar se o Claude Code ou os termos mudarem.
- Fora da v1: macOS e Linux (depois), sincronização própria, mobile, colaboração, importação de PDF, chat com o Agente de estudos, repetição espaçada, editor de Slides, imagens geradas por IA, outros provedores de IA e atualização automática.

## Brand Commitments

- Nome: "learn it". O autor aceitou o risco de marca do nome.
- Licença MIT; código público no GitHub (`paulo-valleriote/learnit`).
- Ícone: conceito A, versionado em `assets/icon/`, de onde saem os arquivos de `build/`.

## Evidence on Hand

- Spec v1 (`docs/spec/v1.md`) e ADRs 0001 (Electron com whisper.cpp em processo separado) e 0002 (IA pelo Claude Code instalado), com os motivos de cada decisão.
- Pesquisas em `.scratch/v1/research/`: transcrição local, framework desktop, distribuição no Windows, Claude Code pela assinatura e OpenRouter.
- Avaliação das gerações: casos sintéticos em `avaliacao/casos/` e rodadas em `avaliacao/rodadas/`. São testes internos, não dados de uso.
- Não há no repositório depoimentos, clientes, casos de uso, imprensa, benchmark de mercado nem métrica de uso. Não invente nenhum deles.
- Ainda não medidos: qualidade e tempo do ditado com corte em trechos; Organizar acima de 11.558 palavras; Slides acima de 907 palavras; Claude Code no Windows com limite esgotado ou chave de API.

## Product Principles

- Os arquivos são a fonte da verdade. A pasta escolhida pela pessoa vale mais que qualquer estado do app, e mudanças feitas por fora aparecem no app.
- Sem servidor próprio: nenhuma conta, backend ou telemetria do app. Quando a IA roda, o envio é explícito, avisado antes e feito pela conta da própria pessoa. Só a checagem de versão nova sai sozinha, e pode ser desligada.
- A IA é opcional e explícita. Roda só por botão, nunca altera as Notas originais, e o resultado vira desatualizado quando elas mudam.
- Falha não apaga trabalho. O texto fica na memória se o salvamento falhar, a versão anterior fica se a geração falhar, e excluir passa pela Lixeira.
- O app diz o que não garante: conteúdo gerado, uso do Claude Code e instalador sem assinatura aparecem para a pessoa, em vez de ficarem escondidos.

## Accessibility & Inclusion

Padrão exigido: WCAG 2.2 AA, em todas as telas e fluxos. Na prática: contraste suficiente nos temas claro e escuro; foco visível; tudo operável pelo teclado, incluindo os atalhos (`Ctrl+D` para Ditado, `Esc` para fechar gavetas e sair da apresentação); leitor de tela nos fluxos principais (escrever, ditar, Organizar e Slides); nenhuma informação transmitida só por cor; movimento apenas para indicar estado, desligado quando o sistema pede redução.

Ainda não auditado: a verificação hoje é manual (spec, seção 12).
