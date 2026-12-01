# Transcrição local (offline) em pt-BR com termos técnicos em inglês

Data da pesquisa: 2026-11-30. Escopo: ditado no Windows (v1), com e sem GPU, com possibilidade de macOS/Linux e redistribuição do app.

## Resumo

- **Whisper (OpenAI) via whisper.cpp** é a opção mais segura para redistribuição: código MIT, pesos MIT, backends CPU/CUDA/Vulkan/OpenVINO, Windows suportado. Qualidade em pt-BR é boa em geral, mas **não consegui verificar um WER pt-BR oficial** (marcado como não verificado). Não tem transcrição parcial nativa de qualidade: o exemplo `whisper-stream` é descrito pelo próprio projeto como "naive".
- **NVIDIA Parakeet-TDT-0.6B-v3** cobre português (25 línguas europeias), entrega pontuação e capitalização e tem modo streaming por script. Porém a **licença está contraditória** entre fontes (CC-BY-4.0 na model card do Hugging Face vs. NVIDIA Open Model License em build.nvidia.com). Antes de distribuir, é preciso confirmar.
- **Vosk** (Apache-2.0) tem modelo pt pequeno (31 MB), mas qualidade fraca (WER 68,92 no CORAA dev). O modelo pt maior do FalaBrasil (1,6 GB) é **GPLv3**, o que é um bloqueio para app distribuído de código fechado.
- **sherpa-onnx** (Apache-2.0) é o runtime mais prático para embutir (Rust, Node/JS, C#; Windows, macOS, Linux; streaming suportado). Não encontrei modelo pt-BR streaming com licença verificada no catálogo dele.

## Candidatos e comparação

| Engine / modelo | Licença (engine / modelo) | Tamanho em disco | pt-BR | Latência CPU / GPU | Parcial ao vivo | Pontuação | Embutir em Tauri/Rust ou Electron/Node |
|---|---|---|---|---|---|---|---|
| whisper.cpp + ggml large-v3-turbo (q5_0 / q8_0) | MIT / MIT | 1,5 GiB (fp16); 547 MiB (q5_0); 834 MiB (q8_0) — via espelhos | Boa em geral; WER pt-BR **não verificado** | CPU: não medido; GPU via CUDA/Vulkan — não medido por mim | Não nativo; `whisper-stream` (SDL2) amostra ~0,5 s, "naive" | Sim (depende do modelo; não verificado) | Biblioteca C/C++ com bindings; integração via Rust (whisper-rs) ou Node (addon). Sidecar de processo é o caminho mais simples. |
| whisper.cpp + ggml small / base | MIT / MIT | 466 MiB / 142 MiB | Pior que turbo; não verificado | Mais leve para CPU | Idem | Sim | Idem |
| OpenAI Whisper (referência) | MIT / MIT | turbo: 809 M params, ~6 GB VRAM | Não verificado (página não lista pt) | — | — | Sim | — |
| NVIDIA Parakeet-TDT-0.6B-v3 (via sherpa-onnx, int8) | Código: Apache-2.0 (sherpa-onnx). **Modelo: conflito** (CC-BY-4.0 vs NVIDIA Open Model License) | Archive ~487 MB (espelho); encoder ~622 MB descompactado (espelho) | Sim, uma das 25 línguas; card diz que o treino é em português europeu | Não medido por mim | Sim: modo streaming por script (chunked); suporte streaming em sherpa-onnx não confirmado para este modelo | Sim (pontuação e capitalização incluídas) | sherpa-onnx: Rust, Node/JS, C# |
| Vosk pt-small 0.3 | Apache-2.0 / Apache-2.0 | 31 MB | Fraca: WER 68,92 (CORAA dev), 32,60 (CV test) | Muito leve (Android/RPi) | Sim (é o ponto forte do Vosk) | Limitada | Biblioteca C/C++ com bindings Node e Python; Rust há crates não verificados |
| Vosk pt FalaBrasil 0.1.1 | Código Vosk Apache-2.0; **modelo GPLv3** | 1,6 GB | Melhor: WER 54,34 (CORAA dev), 27,70 (CV test) | Pesado | Sim | Sim | Bloqueio por GPLv3 para distribuição |
| NVIDIA Riva pt-BR Conformer | Licença Riva (proprietária, aceite no download) | não verificado | Sim (3200+ h pt-BR) | — | — | — | Não recomendado: licença proprietária |
| Canary 1B pt-BR (freds0) | CC-BY-NC-4.0 | não verificado | Sim | — | — | — | Não serve (proíbe uso comercial) |
| NeMo FastConformer pt (OpenVoiceOS, ONNX) | Ver model card de origem (não verificado) | não verificado | Sim | — | Offline, não streaming | — | Via onnx-asr; licença a confirmar |

Não pesquisado nesta rodada (ficam como lacuna): faster-whisper / CTranslate2 (MIT, provavelmente), distil-whisper pt, Moonshine, Windows Speech Recognition / API nativa do Windows (não é embutível e multiplataforma).

## Notas por critério

- **Qualidade pt-BR:** única métrica oficial de pt-BR que verifiquei foi a do Vosk (CORAA, Common Voice). Não tenho WER de Whisper ou Parakeet em pt-BR com fonte primária. Termos técnicos em inglês misturados: não testado por mim; precisa de teste com amostras reais.
- **Tamanho:** Whisper turbo q5_0 (~547 MiB) e Parakeet int8 (~487 MB comprimido) são da mesma ordem. Vosk é o único realmente leve.
- **CPU/GPU:** whisper.cpp suporta CUDA, Vulkan e OpenVINO (CPU x86 e GPU Intel), inclusive com build para Windows. Latências não medidas por mim.
- **Parcial ao vivo:** Vosk é o mais natural (streaming nativo). sherpa-onnx suporta streaming, mas o modelo streaming pt-BR não foi confirmado. Parakeet tem streaming por script, não verificado como caminho de produção.
- **Pontuação:** Parakeet v3 inclui pontuação e capitalização (confirmado no card). Whisper inclui pontuação por padrão (não verificado nesta pesquisa). Vosk não pontua por padrão.
- **Licença de redistribuição:** Whisper (MIT) é o mais limpo. Parakeet exige resolver a contradição de licença. Vosk pequeno é Apache-2.0; o grande é GPLv3.
- **Integração:** sherpa-onnx tem Rust, Node/JS e C#, com Windows, macOS e Linux. whisper.cpp é C/C++ com bindings e é facilmente usado como processo filho.

## Fontes

- whisper.cpp (MIT, backends, whisper-stream, tamanhos de modelos): https://github.com/ggml-org/whisper.cpp
- Modelos ggml (licença MIT, large-v3-turbo; fonte secundária, espelhos): https://huggingface.co/ggerganov/whisper.cpp
- OpenAI Whisper (MIT para código e pesos; tabela de tamanhos): https://github.com/openai/whisper
- NVIDIA Parakeet-TDT-0.6B-v3 (25 línguas, pt, pontuação, streaming por script, CC-BY-4.0 no card): https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3
- Parakeet na NGC (CC-BY-4.0): https://catalog.ngc.nvidia.com/orgs/nvidia/-/collections/parakeet-tdt-0.6b/
- Parakeet no build.nvidia.com (NVIDIA Open Model License): https://build.nvidia.com/nvidia/parakeet-tdt-0_6b/modelcard
- sherpa-onnx (Apache-2.0, plataformas, bindings Rust/Node/C#, streaming): https://github.com/k2-fsa/sherpa-onnx
- sherpa-onnx, modelos NeMo transducer (tamanho int8 do Parakeet v3): https://csukuangfj.github.io/sherpa/onnx/pretrained_models/offline-transducer/nemo-transducer-models.html
- Espelho do int8 do Parakeet v3 (487 MB, 622 MB encoder; não verificado no release oficial): https://huggingface.co/talatapp/parakeet-tdt-0.6b-v3-onnx-split
- Vosk, catálogo de modelos (Apache-2.0 / GPLv3, tamanhos, WER): https://alphacephei.com/vosk/models
- Riva pt-BR (licença proprietária): https://catalog.ngc.nvidia.com/orgs/nvidia/riva/models/speechtotext_pt_br_conformer
- Canary 1B pt-BR (CC-BY-NC-4.0): https://huggingface.co/freds0/canary-1b-ptbr

## Itens não verificados

- WER pt-BR de Whisper (qualquer tamanho) e de Parakeet v3.
- Latências reais em CPU e GPU Windows.
- Tamanho exato do release oficial do sherpa-onnx (só espelhos).
- Suporte streaming em sherpa-onnx para o Parakeet v3.
- Licença do modelo OpenVoiceOS (ONNX de NeMo pt).
- Bindings Rust para Vosk e sherpa-onnx (crates específicos).

## Recomendação

Para v1 (Windows, com ou sem GPU, possível distribuição):

1. **Engine principal: whisper.cpp com ggml large-v3-turbo quantizado (q5_0)**, rodando como processo filho ou via binding Rust. Licença MIT limpa para código e modelo, GPU via CUDA ou Vulkan, funciona em CPU. Use um modelo menor (small) como alternativa para máquinas fracas.
2. **Parcial ao vivo:** o Whisper não é streaming nativo. Para a v1, aceite transcrição por trecho (chunks de alguns segundos) ou use Vosk pt-small só para a prévia ao vivo, e Whisper para o texto final. Isso precisa de teste.
3. **Antes de decidir de vez, medir:** rodar 20 a 30 ditados reais em pt-BR com termos técnicos (ex.: "deploy", "commit", "API") em Whisper turbo, small e Parakeet v3 via sherpa-onnx. Medir WER e latência em CPU e GPU. Só o Parakeet exige esclarecer a licença do modelo antes de qualquer distribuição.
4. **Evitar:** modelos GPLv3 (FalaBrasil) e CC-BY-NC (Canary pt-BR) para app distribuído.
