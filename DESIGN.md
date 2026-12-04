---
name: learn it
description: Notas de estudo no seu computador, em arquivos comuns, com leitura em primeiro plano e IA opcional.
colors:
  # Valores do tema claro. O escuro está em tokens.css e em .impeccable/design.json (colorMeta.<token>.dark).
  base: "#e9edf7"
  coluna: "#f2f4fb"
  folha: "#fbfcfe"
  elevado: "#ffffff"
  tinta: "#1b2541"
  fraco: "#535d76"
  linha: "#d6dbe6"
  borda: "#79839c"
  acao: "#2d48c0"
  acao-tinta: "#ffffff"
  acao-texto: "#2d48c0"
  sel: "#d7e3ff"
  sel-tinta: "#1b2541"
  perigo: "#be2517"
  perigo-tinta: "#ffffff"
  atencao-f: "#fee5b0"
  erro-f: "#b82d67"
  contra-f: "#7a41af"
  lacuna-f: "#046f87"
typography:
  display:
    fontFamily: '"Segoe UI Variable Display", "Segoe UI", sans-serif'
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.25
  headline:
    fontFamily: '"Segoe UI Variable Display", "Segoe UI", sans-serif'
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.25
  title:
    fontFamily: '"Segoe UI Variable Display", "Segoe UI", sans-serif'
    fontSize: "18px"
    fontWeight: 700
    lineHeight: 1.25
  body:
    fontFamily: '"Segoe UI Variable Text", "Segoe UI", sans-serif'
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.65
  ui:
    fontFamily: '"Segoe UI Variable Text", "Segoe UI", sans-serif'
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: '"Segoe UI Variable Text", "Segoe UI", sans-serif'
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.45
  code:
    fontFamily: '"Cascadia Mono", Consolas, monospace'
rounded:
  raio: "6px"
  raio-g: "10px"
spacing:
  space-1: "4px"
  space-2: "8px"
  space-3: "12px"
  space-4: "16px"
  space-6: "24px"
  space-8: "32px"
components:
  button-default:
    backgroundColor: "{colors.elevado}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.raio}"
    padding: "0 12px"
    height: "32px"
  button-primary:
    backgroundColor: "{colors.acao}"
    textColor: "{colors.acao-tinta}"
    rounded: "{rounded.raio}"
    padding: "0 12px"
    height: "32px"
  button-danger:
    backgroundColor: "{colors.perigo}"
    textColor: "{colors.perigo-tinta}"
    rounded: "{rounded.raio}"
    padding: "0 12px"
    height: "32px"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.tinta}"
    rounded: "{rounded.raio}"
    padding: "0 12px"
    height: "32px"
  input-text:
    backgroundColor: "{colors.elevado}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.raio}"
    padding: "0 8px"
    height: "32px"
  item-selected:
    backgroundColor: "{colors.sel}"
    textColor: "{colors.sel-tinta}"
    rounded: "{rounded.raio}"
    padding: "4px 8px"
  flag-card:
    backgroundColor: "{colors.elevado}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.raio-g}"
    padding: "12px"
  dialog:
    backgroundColor: "{colors.elevado}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.raio-g}"
    padding: "24px"
    width: "min(400px, 100% - 32px)"
---

# Design System: learn it

## Overview

**Creative North Star: "A pasta comum"**

O learn it é uma pasta de arquivos comuns que sabe ler. Cada Assunto é uma pasta, e cada Nota é um arquivo Markdown com o título como nome. A interface respeita essa origem: a lista de Assuntos e Notas lê como um explorador de arquivos, sem ornamento, e o que está pendente aparece como texto, não como enfeite.

O tom é editorial de leitura. A Nota é a protagonista: ela fica sobre a folha mais clara da coluna de trabalho, com texto de 15 px, entrelinha de 1,65 e até 68 caracteres por linha. Os controles recuam para sair do caminho da leitura: bordas finas, altura fixa de 32 px e um único azul de ação.

Três rejeições estão confirmadas. O learn it não parece um chat com IA, porque a IA é uma ação pontual e explícita, não uma conversa. Também não parece uma landing page com gradiente e chamada grande, nem um painel de métricas com cartões e gráficos. Antes do primeiro envio das Notas à IA, o app mostra a privacidade.

**Key Characteristics:**
- Pasta de arquivos: Assuntos e Notas são pastas e arquivos; nada fica escondido num banco.
- Leitura primeiro: o documento sobre a folha, em 15 px, com medida de 68ch.
- Controles discretos: 32 px de altura, borda `borda`, raio de 6 px, um botão preenchido por ação confirmada.
- Profundidade por tom e sombra: a cor separa as superfícies; a sombra, tingida pela tinta, levanta controles, cartões e o que flutua, em três níveis.
- Avisos marcados por forma e rótulo, nunca só por cor.

## Colors

Paleta de neutros azulados e frios, com um único azul-tinta como cor de ação. Cor de alerta e de Avisos entra só onde o texto precisa de sinal: erro, contradição, lacuna e desatualizado. Os slides gerados seguem uma paleta própria e fixa, descrita em Components.

### Primary
- **Azul-tinta** (#2d48c0 claro / #4566d9 escuro): `acao`. Preenchimento do botão que confirma uma ação, como Organize, Generate slides, Continue e Download.
- **Branco sobre azul-tinta** (#ffffff nos dois temas): `acao-tinta`. Texto do botão primário.
- **Azul de foco** (#2d48c0 claro / #a2bcff escuro): `acao-texto`. Contorno de foco, links de fonte, cursor, marca de inserção do ditado, barra de progresso e a barra do item selecionado.

### Secondary
- **Azul de seleção** (#d7e3ff claro / #2c3d6c escuro): `sel`. Fundo do item selecionado, seleção de texto, marca-texto do trecho de um Aviso e faixa de desatualizado.
- **Azul-noite sobre seleção** (#1b2541 claro / #e4e8f0 escuro): `sel-tinta`. Texto do item selecionado e da seleção.

### Tertiary
- **Vermelho de alerta** (#be2517 claro / #f8907f escuro): `perigo`. Texto de alerta e fundo do botão que exclui ou fecha perdendo texto.
- **Branco sobre vermelho** (#ffffff claro / #230704 escuro): `perigo-tinta`. Texto do botão de perigo.
- **Framboesa de possível erro** (#b82d67 claro / #f696b4 escuro): `erro-f`. Sublinhado ondulado e o nome "Possible error".
- **Ameixa de contradição** (#7a41af claro / #c8a5f0 escuro): `contra-f`. Sublinhado duplo e o nome "Contradiction".
- **Petróleo de lacuna** (#046f87 claro / #74cde2 escuro): `lacuna-f`. Sublinhado tracejado e o nome "Gap".
- **Âmbar pálido** (#fee5b0 claro / #4f3815 escuro): `atencao-f`. Borda da faixa "Outdated" e fundo do trecho aceso.

### Neutral
- **Névoa da janela** (#e9edf7 claro / #0e121e escuro): `base`. Janela, coluna de Assuntos, barra de título e gaveta de Assuntos.
- **Névoa clara** (#f2f4fb claro / #141927 escuro): `coluna`. Coluna de Notas, barra inferior e fundo do painel de Avisos.
- **Papel do documento** (#fbfcfe claro / #1a202f escuro): `folha`. Fundo da Nota, do documento da Versão organizada e do primeiro uso.
- **Branco elevado** (#ffffff claro / #252c3e escuro): `elevado`. Botões, campos, cartões de Aviso, menus e diálogos.
- **Azul-noite de texto** (#1b2541 claro / #e4e8f0 escuro): `tinta`. Texto principal.
- **Ardósia de apoio** (#535d76 claro / #a9b1c5 escuro): `fraco`. Texto secundário, títulos de coluna, datas e metadados.
- **Cinza de divisória** (#d6dbe6 claro / #333a4d escuro): `linha`. Divisórias, bordas de cartão, menu e diálogo.
- **Cinza-aço de borda** (#79839c claro / #7c869f escuro): `borda`. Borda de controle: botões e campos.

Três derivados também estão em `tokens.css`, fora da tabela da spec. São misturas dos tokens acima, não cores novas, e por isso não entram no frontmatter:
- **Hover de ação** (`acao-hover`): 82% de `acao` misturado com `tinta` no claro e com `base` no escuro.
- **Hover de perigo** (`perigo-hover`): 82% de `perigo` misturado com `tinta` no claro e com `base` no escuro.
- **Sombra** (`sombra`): `tinta` a 16% no claro; `base` a 80% no escuro. A sombra é tingida, nunca preta pura.

Cinco tokens estão declarados em `tokens.css` sem nenhum uso: `ok`, `atencao`, `erro`, `contra` e `lacuna`. Ficam ali porque um teste confere a tabela da spec. Nenhum componente os usa, e não se deve criar um uso para eles sem decisão.

### Named Rules
**The One Fill Rule.** Botão preenchido é reservado à ação que confirma: `acao` para avançar ou gerar, `perigo` para excluir ou fechar perdendo algo. Todo o resto é contornado ou discreto.

**The Three Marks Rule.** Cada tipo de Aviso tem sua cor, seu sublinhado (ondulado, duplo ou tracejado) e seu nome escrito. Nenhum tipo é lido só pela cor.

## Typography

**Display Font:** Segoe UI Variable Display (com Segoe UI, sans-serif)
**Body Font:** Segoe UI Variable Text (com Segoe UI, sans-serif)
**Label/Mono Font:** Cascadia Mono (com Consolas, monospace), só para caminhos e comandos.

**Character:** a fonte do próprio Windows, sem voz de marca. A tipografia recua atrás do texto. Títulos e corpo usam a mesma família, e a diferença vem de peso e tamanho.

### Hierarchy
- **Display** (600, 22 px, 1,25): título editável da Nota, sem borda.
- **Headline** (700, 20 px, 1,25): título de diálogo e de tela, como "Where should your notes live?".
- **Title** (700, 18 px, 1,25): título de seção no documento da Versão organizada.
- **Body** (400, 15 px, 1,65, até 68ch): texto de leitura. Na Nota, a medida fica centralizada; no documento, alinhada à esquerda.
- **UI** (400, 14 px, 1,45): rótulos de botão, itens de lista, campos e menus.
- **Section heading** (700, 14 px, `fraco`): títulos de coluna, como Subjects, Notes e Flags.
- **Label** (400, 12 px, 1,45, `fraco`): metadados, datas, contagens de Avisos e texto de apoio de menu.

### Named Rules
**The Reading Measure Rule.** Texto para ler fica em 15 px, com entrelinha de 1,65 e no máximo 68 caracteres por linha. Controles ficam em 14 px.

## Layout

Três colunas no desktop: Assuntos (200 px), Notas (268 px, em `coluna`, com o canto superior esquerdo arredondado a 10 px) e a folha, com o resto da janela. O painel de Avisos (288 px) fica à direita quando há Versão organizada ou Slides.

Abaixo de 1180 px, os Avisos viram gaveta, aberta pelo botão "Flags". Abaixo de 900 px, os Assuntos também viram gaveta. Abaixo de 720 px, as Notas viram gaveta. Entre 720 e 899 px, a coluna de Notas tem 256 px. A gaveta é um popover fixo logo abaixo da barra de título, com borda, sombra e raio de 10 px só no canto interno.

A barra de título tem 36 px. O Windows desenha os controles de janela e o fundo, com `base`, e os símbolos em `tinta`. O app desenha só o nome "learn it", em 12 px, na mesma faixa. As cores da moldura são espelhadas em `src/shared/title-bar.ts` e conferidas por teste. A barra inferior tem 40 px, fundo `coluna` e borda superior `linha`. Ela aparece só quando há Ditado, geração ou atualização.

O ritmo usa espaços de 4 px: 4, 8, 12, 16, 24 e 32. A Nota tem 24 px no topo e 32 px nas laterais. As telas de geração têm 16 px no topo e 32 px nas laterais. Os controles de altura fixa são de 32 px. Abaixo de 900 px, a barra da Nota mostra só ícones.

## Elevation & Depth

Profundidade por tom e por sombra. Na ordem do claro, o fundo vai de `base` a `coluna`, depois `folha`, e termina em `elevado`, que é branco. No escuro, a ordem é a mesma e `elevado` fica um degrau acima de `folha`. Controles, cartões e diálogos ficam em `elevado` e se separam por borda `linha` ou `borda`. A sombra levanta só o que está por cima do conteúdo, em três níveis, e é tingida pela tinta. Sobre o diálogo, um véu escuro separa a janela.

Os controles com fundo ganham sombra leve. Campos não ganham: o contorno de `borda` já os separa, como numa caixa de texto. Botões sem fundo, controles desabilitados, colunas e a folha não têm sombra.

### Shadow Vocabulary
- **Leve** (`sombra-leve`, `0 1px 2px`): botões com fundo: padrão, primário e de perigo.
- **Cartão** (`sombra-cartao`, `0 2px 8px`): cartões de Aviso e miniaturas de slide.
- **Flutuante** (`sombra-flutua`, `0 8px 24px`): menu de Move, gavetas e diálogos.
- **Véu de diálogo** (`dialog::backdrop`, `rgb(0 0 0 / 40%)`): não é sombra de elevação. Separa o diálogo do resto da janela.

### Named Rules
**The Shadow Levels Rule.** Cada superfície tem um nível de sombra ou nenhum. Leve para botão com fundo, cartão para Aviso e miniatura, flutuante para o que fica por cima do conteúdo. Texto de leitura, colunas e a folha não têm sombra, nem botão sem fundo nem controle desabilitado.

**The Sheet Rule.** Texto de leitura fica sobre `folha`, nunca sobre `coluna` ou `elevado`.

## Shapes

Dois raios de 6 px e 10 px. O de 6 px fica no que a pessoa toca: botões, campos e itens da lista. O de 10 px fica no que contém: cartões de Aviso, diálogos, menus, gavetas e miniaturas de slides. As bordas têm 1 px: `borda` nos controles e `linha` nos contêineres e divisórias.

A única forma fora desse sistema é a barra de 3 px do item selecionado, com raio de 2 px. O app não tem círculos nem ícones coloridos. Os ícones são monocromáticos e herdam a cor do texto.

## Components

**Caráter: tátil e firme**, como a pessoa descreveu. No código, isso vira contorno visível, sombra leve, altura fixa de 32 px e preenchimento só no botão de ação. A resposta ao hover é discreta, com 8% de tinta. Se "tátil" pedir mais resposta, é mudança de visual, não de documentação.

### Buttons
- **Shape:** raio de 6 px (`raio`), altura de 32 px (`controle`), padding de 0 12 px.
- **Default:** fundo `elevado`, borda de 1 px `borda` (3,8:1 sobre `elevado` nos dois temas, acima dos 3:1 exigidos para componente de interface), texto `tinta`, sombra leve. Hover: 8% de `tinta` sobre `elevado`.
- **Primary** (`button.primary`): fundo e borda `acao`, texto `acao-tinta`, peso 600, sombra leve. Hover: fundo e borda `acao-hover`.
  - **Contraste:** o texto do botão tem 14 px, então precisa de 4,5:1. Com branco, o repouso dá 7,5:1 no claro e 5,05:1 no escuro. O hover dá 8,6:1 no claro e 6,5:1 no escuro.
- **Danger** (`button.danger`): fundo e borda `perigo`, texto `perigo-tinta`, peso 600, sombra leve. Hover: fundo e borda `perigo-hover`, com o mesmo texto. No hover, o texto `#230704` fica em 6,0:1 no escuro e o branco em 7,5:1 no claro. Só para confirmar exclusão ou fechamento que perde texto.
- **Quiet** (`button.quiet`): sem fundo, sem borda e sem sombra, hover com 6% de `tinta`. Para ações de cabeçalho, como "+ Subject".
- **Icon-only:** quadrado de 32 px, quiet. Exige `aria-label` e `title`.
- **Disabled:** opacidade de 0,5 e sem sombra.
- **Pressed** (`aria-pressed="true"`, como Dictate em andamento): fundo `sel`, texto `sel-tinta`, borda `acao-texto`.
- **Alto contraste do Windows** (`forced-colors`): ícones em `ButtonText`; item selecionado e botão ligado em `Highlight`.
- **Hierarquia na janela principal:** contorno só em "+ Note" e "Dictate". "Move" e "Delete" da Nota são discretos.

### Inputs
- **Style:** altura de 32 px, padding de 0 8 px, fundo `elevado`, borda de 1 px `borda`, raio de 6 px, texto `tinta`, sem sombra.
- **Focus:** contorno de 2 px `acao-texto`, com deslocamento de 1 px.
- **Inline edit:** o título e o corpo da Nota não têm borda nem fundo. O campo é o próprio texto.
- **Error:** texto de alerta em `perigo`, sem caixa, com `role="alert"`.

### Lists and selection
- **Item:** linha de no mínimo 32 px, padding de 4 px por 8 px, sem borda. Hover com 6% de `tinta`.
- **Selected** (`aria-current`): fundo `sel`, texto `sel-tinta`, barra de 3 px em `acao-texto` com inset de 8 px no topo e na base. O metadado de 12 px herda a cor do item selecionado.

### Flags (Avisos)
- **Flag card:** fundo `elevado`, borda de 1 px `linha`, raio de 10 px, padding de 12 px, sombra de cartão, 8 px de margem inferior. O título traz o número e o nome do tipo, como "1. Possible error", na cor do tipo. O texto do aviso vai em 13 px.
- **Card aceso:** a borda passa a `acao-texto`, junto com o trecho.
- **Mark in the document:** o trecho tem fundo `sel` e o sublinhado do tipo. Aceso, o fundo vira `atencao-f`.
- **Outdated notice:** faixa `sel` com borda esquerda de 3 px `atencao-f`, padding de 8 px por 12 px e texto `tinta`. A borda âmbar é decorativa. A informação está no texto "Outdated.".

### Dialogs and menus
- **Dialog:** largura `min(400px, 100% - 32px)`, padding de 24 px, borda de 1 px `linha`, raio de 10 px, fundo `elevado`, sombra flutuante, véu de 40%. O título é h1 de 20 px. O texto tem 12 px acima e 16 px abaixo. Os botões ficam à direita, com 8 px entre si. O foco inicial vai para o botão seguro, como Cancel ou Keep open.
- **Menu:** 220 px de largura, padding de 4 px, borda `linha`, raio de 10 px, fundo `elevado`, sombra flutuante. O título do menu é de 12 px em `fraco`.

### Bottom bar and alerts
- **Bottom bar:** 40 px de altura, fundo `coluna`, borda superior `linha`, padding de 0 16 px. A barra de progresso tem 160 px e usa `acao-texto`. Falha do Ditado vira `role="alert"` com "Try again" e "Discard".
- **Alert text:** sem caixa, em `perigo`, com 12 px de margem inferior.

### Generated slides (SVG)
Os slides gerados ficam fora dos tokens do app. Usam uma paleta fixa nos dois temas, em Segoe UI, com viewBox de 1280 × 720.
- Fundo `#f3f6fc`, painel `#dfe7fa`, texto `#1b2541`, secundário `#4a5570` e destaque `#2a44bc`. Sobre o fundo, o texto tem 13,98:1, o secundário 6,87:1 e o destaque 7,32:1.
- Capa: título de 60 px em negrito, com barra de destaque; subtítulo de 30 px em secundário.
- Tópicos: título de 48 px em negrito; itens de 32 px com marcador circular em destaque; texto final de 28 px em secundário.
- Revisão: rótulo "REVIEW" ou "REVISÃO" de 24 px em negrito e destaque; pergunta de 40 px em um painel de 1152 × 440 com raio de 16; resposta de 32 px.
- Miniatura no app: 16:9, borda `linha`, raio de 10 px, sombra de cartão. Slide inválido vira cartão tracejado em `erro-f` com "Invalid slide".

### Presentation
A apresentação em tela cheia é um `<dialog>` modal com fundo `#000`, fora dos tokens. Ela é a única superfície com preto puro.

### Icons
Fluent UI System Icons de 16 px, usados como máscaras com `currentColor`: rename, delete, folder_arrow_right e settings.

## Do's and Don'ts

### Do:
- **Do** usar `folha` como fundo de todo texto de leitura: Nota, documento da Versão organizada e primeiro uso.
- **Do** manter o texto de leitura em 15 px, com entrelinha de 1,65 e até 68ch por linha (The Reading Measure Rule).
- **Do** marcar cada tipo de Aviso com cor, sublinhado e nome escrito (The Three Marks Rule).
- **Do** reservar `acao` e `perigo` para o botão que confirma. Todo o resto é contornado ou discreto (The One Fill Rule).
- **Do** dar `aria-label` e `title` a todo botão só com ícone.
- **Do** usar `acao-texto` para foco, links de fonte, cursor e marca de inserção.
- **Do** manter os espaços em múltiplos de 4 px.
- **Do** tingir a sombra com `tinta` (claro) ou `base` (escuro), nunca com preto puro (The Shadow Levels Rule).

### Don't:
- **Don't** pôr sombra em coluna, folha, texto de leitura, botão sem fundo, controle desabilitado ou campo (The Shadow Levels Rule).
- **Don't** pôr texto de leitura sobre `coluna` ou `elevado` (The Sheet Rule).
- **Don't** marcar um tipo de Aviso só com cor.
- **Don't** usar `filter: brightness` no hover de botão preenchido. Ele não passa pelos tokens e, no tema escuro, levou o branco sobre `acao` a 4,45:1. Use `acao-hover` e `perigo-hover`.
- **Don't** usar `perigo` fora de alerta e de ação destrutiva.
- **Don't** criar cor nova. A paleta são os 24 tokens de `tokens.css` e os três derivados da seção Colors; os cinco sem uso não são ponto de partida.
- **Don't** pôr chat, painel de métricas, hero com gradiente ou chamada grande de marketing. São as três rejeições confirmadas.
- **Don't** usar `#000` fora da apresentação em tela cheia.
