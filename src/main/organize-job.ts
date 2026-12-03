// Assunto de uma geração em andamento (spec, seção 7): renomeado pelo app, o resultado vai para o nome novo;
// excluído, nada é gravado.
export function startJob(subject: string) {
  let current: string | undefined = subject
  return {
    subject: () => current,
    renamed(from: string, to: string) {
      if (current === from) current = to
    },
    removed(name: string) {
      if (current === name) current = undefined
    },
  }
}
