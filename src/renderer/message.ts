// O Electron prefixa o erro com o nome do canal; a pessoa só precisa da frase.
export const message = (reason: unknown) =>
  String(reason instanceof Error ? reason.message : reason).replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, '')
