# learn it

App pessoal para registrar o que se está estudando, por escrita ou voz, e usar IA para organizar essas notas e gerar slides de revisão.

## Language

Os termos são usados em português no planejamento; a interface é em inglês e usa o nome indicado em cada um.

**Assunto**:
Aquilo que está sendo estudado; agrupa Notas.
_Na interface_: Subject
_Avoid_: Tema, matéria, projeto, pasta

**Nota**:
Registro em texto, escrito ou ditado pelo usuário, que pertence a um Assunto. Continua podendo ser editada e receber novos Ditados; o usuário decide quando começar outra. É a Nota original: o Agente de estudos nunca a altera.
_Na interface_: Note
_Avoid_: Anotação, entrada

**Ditado**:
Criação de texto de uma Nota pela voz do usuário.
_Na interface_: Dictation (ação: Dictate)
_Avoid_: Gravação, áudio

**Agente de estudos**:
A IA que trabalha sobre as Notas de um Assunto quando o usuário pede.
_Na interface_: Study agent
_Avoid_: Assistente, chat, tutor

**Organizar**:
Ação explícita que pede ao Agente de estudos uma Versão organizada de um Assunto.
_Na interface_: Organize
_Avoid_: Resumir, reescrever

**Versão organizada**:
Reapresentação das Notas de um Assunto produzida pelo Agente de estudos, separada das Notas originais e que pode ser regerada.
_Na interface_: Organized version
_Avoid_: Resumo, notas corrigidas

**Aviso**:
Algo que o Agente de estudos percebeu estar faltando, errado ou contraditório nas Notas, ou que o usuário deixou pendente, apontado à parte em vez de completado ou corrigido.
_Na interface_: Flag
_Avoid_: Correção, sugestão

**Slides**:
Material visual de apoio e revisão que o Agente de estudos gera a partir das Notas originais de um Assunto, um conjunto por Assunto, e que pode ser regerado. Cada unidade é um Slide.
_Na interface_: Slides (cada unidade: Slide)
_Avoid_: Apostila, apresentação, deck

**Slide de revisão**:
Slide em formato de pergunta e resposta.
_Na interface_: Review slide
_Avoid_: Flashcard, quiz
