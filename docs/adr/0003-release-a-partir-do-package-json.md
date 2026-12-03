---
status: accepted
---

# Release a partir do package.json

A versão do app vem do `package.json` no build, e o aviso de versão nova compara com ele. Com a tag criada à mão e conferida depois pelo workflow, a versão podia ficar fora de sincronia: em 2026-12-03 saiu a tag `v0.1.1` sem o bump, e releases foram publicadas direto pela interface, o que disparou o workflow antes do rascunho.

Decidimos que o `package.json` é a única fonte da versão. Todo push em `main` garante que a versão atual tem release: se não houver, o workflow cria a tag `v<versão>` no commit, roda as mesmas checagens e o instalador do CI e cria um rascunho. Quem publica continua sendo o autor, depois das checagens manuais.

## Considered Options

- **Tag manual, conferida depois pelo workflow:** o erro só aparece depois do push da tag, e depende de lembrar de subir a versão.
- **Ignorar o `package.json` e usar a tag no build:** o instalador teria uma versão e o repositório outra, e o aviso de versão nova dependeria de injetar a versão no empacotamento.
- **release-please:** gera a release a partir dos commits, mas é ação de terceiros, precisa ser fixada por hash e a criação de rascunho teria que ser confirmada.

## Consequences

- Subir `version` no `package.json` é a única ação para liberar uma versão. A tag nunca é digitada à mão.
- Um push em `main` com a release da versão já existente não faz nada.
- Se o rascunho for apagado, o próximo push em `main` cria outro. Para refazer a mesma versão com a tag antiga, apague também a tag: se ela apontar para outro commit, o workflow para com erro.
- A tag é criada com o `GITHUB_TOKEN`, que não dispara outro workflow; por isso o build roda no mesmo workflow, e não por `push: tags`.
