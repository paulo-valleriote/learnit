---
status: accepted
---

# IA pela assinatura do Claude, via Claude Code instalado

O learn it é gratuito, publicado no GitHub, sem conta e sem backend, e precisa de IA para Organizar e gerar Slides. Decidimos que a v1 só chama o `claude` que a própria pessoa instalou e conectou, sem modificá-lo nem tocar em credenciais, para que cada um use a própria assinatura.

## Considered Options

- **OpenRouter com a key da pessoa:** uso claramente permitido, com retenção zero e custo por requisição, mas cobra à parte de quem já assina o Claude.
- **Os dois caminhos:** protege contra mudança de política, mas dobra conexão, erros, privacidade e testes de modelo.

## Consequences

- Os termos da Anthropic pedem key de API a quem desenvolve produtos e põem condições em rodar o Claude Code dentro deles; este uso não foi confirmado. O README diz isso.
- A documentação anuncia que `--bare`, que não lê o login da assinatura, será o padrão do `-p`: uma atualização do Claude Code pode quebrar o app.
- Não há retenção zero nem custo em dólar, e o Claude Code acrescenta e-mail da conta e dados do ambiente ao envio.
- A chamada de IA fica isolada em um módulo, para outro caminho caber depois.
