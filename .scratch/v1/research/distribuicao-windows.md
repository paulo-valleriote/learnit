# Distribuição no Windows para um desenvolvedor individual no Brasil

Data da pesquisa: 2026-11-30.

**Método e limite:** só busca na web. Nenhuma página foi aberta por inteiro; as afirmações vêm de trechos retornados pela busca. "Oficial" indica trecho de página do próprio fornecedor; "terceiros" indica blog, revendedor ou issue. Confirme preços e elegibilidade antes de pagar ou aplicar.

## Resumo

- Certificado **EV não dá mais reputação imediata** no SmartScreen; a mudança é de 2024 (oficial, Microsoft). A afirmação contrária do relatório de framework está desatualizada.
- A reputação é construída com o tempo, pelo hash do arquivo e pelo publicador. Sem assinatura, cada versão nova recomeça do zero (oficial).
- **Azure Artifact Signing** não atende pessoa física no Brasil: para indivíduos, só EUA e Canadá.
- Caminhos sem custo ou baratos: **Microsoft Store com MSIX** (a Microsoft assina), **SignPath Foundation** (só código aberto) e **Certum Open Source** (a partir de €49).

## Assinatura de código

| Opção | Custo | Condições | Fonte |
|---|---|---|---|
| Sem assinatura | zero | Aviso do SmartScreen; o Smart App Control pode bloquear, sem liberar app por app | oficial e Tauri |
| Microsoft Store (MSIX) | zero; conta individual gratuita, com documento e selfie | A Microsoft assina após a certificação. MSI/EXE na Store **não** são reassinados. Disponibilidade para o Brasil **não confirmada** | oficial e terceiros |
| SignPath Foundation | zero | Licença OSI, nada proprietário, projeto já publicado e mantido, "reputação verificável" sem limiar divulgado, build verificável, política de assinatura na página do projeto. O **publicador exibido é a Foundation** | oficial (trechos); um relato diz que os termos estavam como rascunho |
| Certum Open Source (nuvem) | €49 ou US$ 58 | Pessoa física, software aberto não comercial; nome com prefixo "Open Source Developer" | loja Certum; condições via terceiros |
| Certificado OV comercial | cerca de US$ 150 a 510 por ano | Fontes divergem | terceiros |
| Azure Artifact Signing | US$ 9,99/mês | **Indivíduos: só EUA e Canadá**; exige assinatura paga do Azure | oficial (elegibilidade) e terceiros |

Certificados emitidos a partir de março de 2026 valem no máximo cerca de 460 dias (terceiros e loja Certum), então a renovação é anual na prática.

Para o Smart App Control, assinar só o instalador não basta: ele avalia também DLLs e outros componentes carregados (terceiros). Mesmo software assinado pode ser bloqueado enquanto não tiver reputação (relato em Q&A).

## Instaladores e canais

- **NSIS** e **MSI** são gerados pelo Tauri; MSI só é construído no Windows (terceiros). No Electron, ver o relatório de framework.
- **MSIX** é o formato que dá assinatura gratuita pela Store. Suporte de Tauri e Electron a gerar MSIX **não foi verificado**.
- **GitHub Releases**: hospedagem comum para instalador e feed de atualização. Limites e termos **não verificados**.
- **winget**: manifesto no repositório `microsoft/winget-pkgs`; URL HTTPS do próprio publicador, instalação silenciosa, hash conferido e validação automática de segurança. Exigência de assinatura **não encontrada**.

## Atualização automática

- **Tauri:** o updater exige assinatura própria, gratuita e independente do Authenticode. Perder a chave privada impede atualizar as instalações existentes.
- **Electron (electron-updater):** a partir do electron-builder 27, o build Windows falha se não houver `publisherName`. Para app sem assinatura, a saída documentada é `win.verifyUpdateCodeSignature: false`, que instala atualizações **sem verificar a assinatura** (guia de migração; parte das fontes é de versão alpha). Nesse caso o feed precisa ser HTTPS, e o risco de uma atualização adulterada aumenta.
- Mudar o nome no certificado quebra a atualização de quem já instalou, a menos que os dois nomes sejam listados na transição (terceiros).

## Não verificado

- Disponibilidade da conta individual da Store para o Brasil e regras de certificação para este tipo de app (microfone, binários de transcrição, download de modelo).
- Geração de MSIX com Tauri ou Electron.
- Requisito de assinatura no winget.
- Preço final de certificados OV para pessoa física no Brasil.

## Recomendação

1. **Uso próprio e primeiros testadores:** instalador NSIS publicado no GitHub Releases, sem assinatura, com instrução sobre o aviso do SmartScreen. Quem tiver Smart App Control ligado pode não conseguir instalar.
2. **Se o projeto for código aberto:** pedir a SignPath Foundation depois da primeira versão publicada; Certum Open Source é a alternativa paga e com o seu nome.
3. **Se for fechado, ou para instalação sem avisos:** avaliar a Microsoft Store com MSIX, depois de confirmar o item do Brasil e o empacotamento no framework escolhido.
4. Não comprar certificado EV por causa do SmartScreen.

## Fontes

- [SmartScreen reputation (Microsoft Learn)](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)
- [Status dos recursos de distribuição (Microsoft Learn)](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/distribution-feature-status)
- [Opções de assinatura de código (Microsoft Learn)](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options)
- [FAQ da Microsoft Store](https://learn.microsoft.com/en-us/windows/apps/publish/faq/get-started-with-the-microsoft-store)
- [App Control for Business e Smart App Control](https://learn.microsoft.com/en-us/windows/security/application-security/application-control/app-control-for-business/appcontrol)
- [Tauri: assinatura no Windows](https://v2.tauri.app/distribute/sign/windows/)
- [Tauri: updater](https://v2.tauri.app/plugin/updater/)
- [SignPath Foundation: condições](https://signpath.org/terms.html)
- [Certum: loja de code signing](https://shop.certum.eu/code-signing.html)
- [Certum: Open Source Code Signing na nuvem](https://certum.store/open-source-code-signing-on-simplysign.html)
- [winget: envio de manifesto](https://docs.microsoft.com/en-us/windows/package-manager/package/winget-validation)
- [electron-builder: mudanças de build na v27](https://www.electron.build/docs/migration/v27-build-changes/)
- Terceiros: [custo de certificados](https://dawloom.com/blog/code-signing-certificate-cost/), [Smart App Control](https://textslashplain.com/2026/04/28/smart-app-control/)
