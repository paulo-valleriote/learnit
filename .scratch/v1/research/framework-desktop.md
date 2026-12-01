# Framework desktop para v1 (Windows primeiro, macOS e Linux abertos)

Data da pesquisa: 2026-11-30.

## Resumo

- Candidatos: **Tauri 2** (WebView2 no Windows, WebKit no macOS/Linux, backend em Rust) e **Electron** (Chromium embutido, backend em Node.js). Ambos são multiplataforma e permitem reaproveitar uma interface web.
- Para um app local, sem backend, que precisa de microfone, binários de STT (whisper.cpp / sherpa-onnx), acesso a pasta do usuário e exportação de PDF, o **Electron** tem menos atrito de implementação (Node chama binários e lê arquivos com facilidade, `printToPDF` pronto, `safeStorage` documentado). O **Tauri** é mais leve e tem atualizador oficial, mas exige mais código em Rust e configuração de escopos de arquivo.
- Recomendação: **Electron + TypeScript**, com whisper.cpp ou sherpa-onnx rodando como processo filho, detalhes na seção final. Se o tamanho do instalador for prioridade, Tauri é a alternativa viável; a decisão depende de quão confortável você está com Rust.

## Fontes primárias consultadas

- Tauri: pré-requisitos (https://v2.tauri.app/start/prerequisites/), updater (https://v2.tauri.app/plugin/updater/), fs plugin (https://v2.tauri.app/plugin/file-system/), versões do WebView (https://v2.tauri.app/reference/webview-versions/).
- Electron: `webContents.printToPDF` (https://www.electronjs.org/docs/latest/api/web-contents), `safeStorage` (https://www.electronjs.org/docs/latest/api/safe-storage), `session` (https://www.electronjs.org/docs/latest/api/session), assinatura de código (https://www.electronjs.org/docs/latest/tutorial/code-signing).
- Microsoft: flags do WebView2 (https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/webview-features-flags).
- whisper.cpp: README do repositório (https://github.com/ggml-org/whisper.cpp), MIT.
- sherpa-onnx: documentação (https://k2-fsa.github.io/sherpa/onnx/index.html).
- electron-builder auto-update: a URL consultada retornou 404; **não verificado** nesta pesquisa.

Itens marcados como **[não verificado]** não foram confirmados em fonte primária nesta sessão.

## Comparação por critério

### 1. Acesso ao microfone

- **Electron**: a captura usa a API web padrão `getUserMedia`. A permissão passa por `session.setPermissionRequestHandler`, em que câmera e microfone chegam com o nome `media` (não existe entrada `microphone`). Deve-se implementar também `setPermissionCheckHandler`, segundo a doc. Fonte: https://www.electronjs.org/docs/latest/api/session
- **Tauri (WebView2 no Windows)**: também usa `getUserMedia`. O WebView2 expõe o evento `PermissionRequested`; a doc de flags da Microsoft não trata do comportamento padrão de microfone. **[não verificado]**: se o Tauri concede a permissão automaticamente ou se o app precisa tratá-la. Testar cedo.
- **Linux (WebKitGTK)**: exige pacotes de sistema `webkit2gtk-4.1` (fonte: pré-requisitos do Tauri). Suporte a `getUserMedia` no WebKitGTK **[não verificado]**.

### 2. Integração com STT local (whisper.cpp, sherpa-onnx)

- **whisper.cpp**: licença MIT. Plataformas listadas incluem Windows (MSVC e MinGW), Linux, macOS e WebAssembly. Backends de aceleração: Metal/Core ML (Apple), CUDA (NVIDIA), Vulkan (multiplataforma), OpenVINO (Intel), ROCm/HIP (AMD), OpenBLAS (CPU). Há um exemplo `whisper-server` com API HTTP estilo OAI. Há binding JavaScript no repositório. Não há menção explícita a Electron ou Tauri. Fonte: https://github.com/ggml-org/whisper.cpp
- **sherpa-onnx**: usa ONNX Runtime; funciona offline ("durante o reconhecimento de fala, não precisa acessar a Internet"). Oferece binários pré-compilados para Windows x64, x86 e arm64, além de compilação a partir do código-fonte, com ou sem CUDA. Lista bindings para C, Node-Addon, Python, Go, Rust, C#, Flutter, Swift, Kotlin, WebAssembly e **"Tauri Desktop Apps"**. Suporta Whisper além de modelos Zipformer, com modo streaming e não streaming. Licença **[não verificado]** nesta sessão (a página estava truncada); o repositório GitHub costuma ser Apache 2.0, confirmar antes de usar.
- **Implicação para o Electron**: a forma mais simples é rodar o binário do whisper.cpp (`whisper-cli` ou `whisper-server`) ou o executável do sherpa-onnx como processo filho, via `child_process`, e falar com ele por stdin/stdout ou HTTP local. Isso mantém o app de interface isolado do motor.
- **Implicação para o Tauri**: o caminho mais direto é crate Rust ou o processo filho com `tauri-plugin-shell`. A doc do sherpa-onnx lista o Tauri explicitamente.

### 3. Ler e escrever Markdown em pasta escolhida pelo usuário, com observação de edições externas

- **Tauri (plugin fs)**: escopos definem quais caminhos podem ser acessados (`allow`/`deny`, variáveis como `$HOME`). `deny` tem prioridade. A permissão sozinha não libera o caminho: sem escopo, a operação falha. Para pasta escolhida em tempo de execução, a doc não descreve um fluxo pronto; o caminho provável é adicionar a pasta ao escopo a partir do Rust com `app.fs_scope().allow_directory(...)`. **[inferência, não documentado como padrão]**. O `watch` existe, com debounce (`delayMs`), não recursivo por padrão (`recursive: true` para subpastas), e exige a feature `watch` do `tauri-plugin-fs`. Fonte: https://v2.tauri.app/plugin/file-system/
- **Electron**: acesso direto ao sistema de arquivos com `fs` do Node, sem escopos. Diálogo de pasta via `dialog.showOpenDialog`. Observação via `fs.watch` ou biblioteca como chokidar **[não verificado nesta sessão: não consultei a doc de `fs.watch`]**. Não é necessário configurar escopo.
- **Ponto comum**: edições externas (VS Code, Obsidian, sincronização em nuvem) podem gerar eventos duplicados ou atrasados no Windows. Prever debounce e reconciliação ao reabrir a nota. **[não verificado: comportamento específico de cada editor]**.

### 4. Exportar slides para PDF

- **Electron**: `webContents.printToPDF` aceita `pageSize` (A0 a A6, Letter, Legal, Tabloid, Ledger ou tamanho em polegadas), `landscape` (ignorado se o CSS usar `@page`), e margens em polegadas. Fonte: https://www.electronjs.org/docs/latest/api/web-contents. Isso permite renderizar a apresentação em HTML e gerar PDF sem dependências extras. Diagramas em SVG são preservados no PDF **[não verificado]**.
- **Tauri**: não há API equivalente na doc consultada. Opções: imprimir pelo WebView2 via API nativa (exige código Windows específico, e não é multiplataforma) ou gerar o PDF com uma biblioteca de Node/Rust no lado do app. **[não verificado]**: se o WebView2 expõe `PrintToPdf` que o Tauri consiga chamar sem código nativo próprio. Custo maior que no Electron.

### 5. Armazenar a chave de API do usuário de forma segura

- **Electron `safeStorage`**: cifra strings usando o SO. Windows: chave gerada por **DPAPI**, escopo do usuário do Windows; outros usuários da máquina não leem, mas outros apps na mesma sessão podem. macOS: Keychain (a doc recomenda assinar o app para evitar que o Keychain peça permissão a cada atualização). Linux: depende do secret store (kwallet, gnome-libsecret, portal etc.); se o backend for `basic_text`, o dado **não fica protegido**. Verificar com `safeStorage.getSelectedStorageBackend()`. A API síncrona está obsoleta e será removida no Electron 46; usar a assíncrona. Fonte: https://www.electronjs.org/docs/latest/api/safe-storage
- **Tauri**: a doc de segurança não foi consultada nesta sessão **[não verificado]**. Caminhos conhecidos da comunidade: plugin de keyring (credenciais do Windows Credential Manager, Keychain, libsecret) ou Stronghold (cofre criptografado). Confirmar a documentação antes de decidir.
- Em qualquer um dos dois: a chave não deve ir para o código do app nem para o arquivo Markdown das notas.

### 6. Instalador

- **Electron**: Electron Forge (recomendado pela doc) ou electron-builder. Gera instalador Squirrel.Windows, MSI (WiX) ou NSIS **[NSIS via electron-builder: não verificado nesta sessão]**.
- **Tauri**: gera NSIS e MSI. Para MSI exige o recurso opcional VBSCRIPT do Windows; sem ele, o build falha com "failed to run light.exe" (fonte: pré-requisitos). Se o WebView2 não estiver instalado, o instalador do Tauri o baixa (Windows 10 anterior à versão 1803 ou sem ele).

### 7. Atualização automática

- **Tauri updater**: oficial. A assinatura de atualizações **não pode ser desativada**; a chave privada é obrigatória e, se perdida, não há como publicar atualização para as instalações existentes. O build exige `TAURI_SIGNING_PRIVATE_KEY` no ambiente (arquivo `.env` não funciona). Formato: JSON estático (GitHub Releases, S3) com `version`, `url`, `signature` por plataforma, ou servidor dinâmico (204 se não há atualização). Modos de instalação no Windows: `passive` (recomendado), `basicUi`, `quiet`. Fonte: https://v2.tauri.app/plugin/updater/
- **Electron**: `autoUpdater` do Electron (Squirrel) tem requisitos de assinatura; a doc de assinatura só cita explicitamente o caso do macOS, em que o app precisa estar assinado para atualizar. Para Windows, a doc de atualização referenciada (`electron-updater`, electron-builder) **[não verificado nesta sessão]**. Na prática, atualização no Windows costuma exigir assinatura de código, embora a doc de Electron não afirme isso de forma explícita para todos os cenários.

### 8. Tamanho do app

- **Tauri**: usa WebView2 do sistema no Windows, o que mantém o instalador pequeno (ordem de poucos MB para o app; o WebView2 já vem no Windows 11). **[não verificado: números exatos]**.
- **Electron**: empacota o Chromium; instaladores costumam ter dezenas a centenas de MB **[não verificado: números exatos]**.
- Para este app, o tamanho importa menos do que a complexidade de integração, porque o motor de STT (whisper.cpp com modelo) já terá centenas de MB, dependendo do modelo.

### 9. Pegadinhas conhecidas no Windows

- **WebView2 (Tauri)**: obrigatório; vem no Windows 10 a partir da 1803 e no Windows 11. A doc diz que o WebView2 se atualiza sozinho e que o Chromium resultante varia, então não assumir uma versão específica. Fonte: https://v2.tauri.app/start/prerequisites/ e https://v2.tauri.app/reference/webview-versions/
- **Flags do WebView2**: não usar em produção (a Microsoft avisa que podem mudar). Fonte: https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/webview-features-flags
- **Correção (2026-11-30):** certificado EV não dá mais reputação imediata no SmartScreen; ver [distribuicao-windows](distribuicao-windows.md). Vale sobre o item abaixo.
- **Assinatura de código**: Windows bloqueia apps não assinados por padrão. Desde junho de 2023 exige certificado EV para reputação imediata; a doc do Electron cita o Azure Artifact Signing (antigo Trusted Signing) como opção mais barata, com disponibilidade limitada a alguns países. Fonte: https://www.electronjs.org/docs/latest/tutorial/code-signing
- **SmartScreen**: sem assinatura com reputação, o usuário vê aviso ao instalar. A doc do Electron diz que o Azure Artifact Signing remove esses avisos; o mecanismo exato de reputação não foi verificado.
- **Caminhos e nomes com acentos**: pasta de notas em caminho com caracteres não ASCII ou em OneDrive pode gerar problemas de observação e bloqueio de arquivo **[não verificado]**.
- **Desenvolvimento em WSL**: rodar o app Windows a partir do WSL exige atenção a caminhos (`/mnt/c/...` versus `C:\...`) e ao build feito dentro do Windows, não dentro do Linux. **[não verificado nesta sessão]**.
- **Tauri no Windows**: MSI exige VBSCRIPT; falta de MSVC Build Tools impede o build (fonte: pré-requisitos).

## Recomendação

**Electron + TypeScript** para a v1, por estas razões verificadas:

1. Microfone via `getUserMedia` com handler de permissão explícito.
2. Node chama whisper.cpp ou sherpa-onnx como processo filho sem camada extra em Rust.
3. Exportação de slides para PDF pronta (`printToPDF`), sem código nativo.
4. Armazenamento da chave via `safeStorage`, com a ressalva de Linux (`basic_text`).
5. Acesso direto à pasta de notas sem configuração de escopo.

Custos aceitos: instalador maior e atualização que depende de assinatura de código e de `electron-updater` (não verificado nesta sessão).

**Alternativa**: Tauri, se tamanho e desempenho forem prioridade e você estiver disposto a escrever a parte de arquivos, PDF e chave em Rust, além de validar a permissão de microfone no WebView2 e o PDF antes de começar.

**Antes de decidir, validar com protótipo de ~1 dia**: (a) gravação de microfone no Windows com a permissão configurada; (b) chamada do whisper.cpp em processo filho com um modelo pequeno; (c) PDF de um slide com diagrama SVG; (d) leitura e observação de uma pasta de notas com edição externa.

## Pendências não verificadas

- Licença exata do sherpa-onnx (não lida).
- Documentação de `electron-updater` e NSIS (URL retornou 404).
- Tamanhos reais de instalador de Tauri e Electron.
- Comportamento padrão do microfone no Tauri/WebView2.
- Opção oficial de armazenamento seguro de chave no Tauri.
- Comportamento de `fs.watch` no Windows com edição externa.
