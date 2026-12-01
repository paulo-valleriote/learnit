---
status: accepted
---

# Electron, com whisper.cpp em processo separado

O learn it precisa ler uma pasta de Notas, transcrever a voz localmente e exportar Slides em PDF, com Windows como alvo da v1 sem fechar macOS e Linux. Escolhemos Electron com TypeScript, React e Vite, e whisper.cpp rodando como `whisper-server` em processo separado, acessível só na própria máquina: o Node chama o motor e lê os arquivos diretamente, a exportação para PDF vem pronta e uma falha do motor não derruba o app. O protótipo de validação (microfone, latência e qualidade em pt-BR, PDF e observação da pasta) confirmou a escolha no PC do autor.

## Considered Options

- **Tauri 2:** instalador bem menor e assinatura de atualização própria e gratuita, mas exige Rust, e a pesquisa não encontrou uma API pronta de PDF.
- **Parakeet v3:** fontes contraditórias sobre a licença do modelo e treino em português europeu.
- **Vosk:** transcreve ao vivo, mas o modelo pequeno erra muito em pt-BR e o grande é GPLv3.
- **Binding nativo ou `whisper-cli`:** o binding deixa uma falha do motor derrubar o app e fragiliza a compilação; o `whisper-cli` recarrega o modelo a cada Ditado.

## Consequences

- O instalador é maior, e atualizar sem assinatura de código exige desligar a verificação no Electron.
- O app traz o motor em Vulkan e em CPU; o build Vulkan para Windows é nosso, porque o release oficial conferido (b5907) só traz CPU, BLAS e CUDA.
