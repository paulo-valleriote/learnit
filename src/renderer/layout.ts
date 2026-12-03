/** Quais colunas viram gaveta na largura da janela (spec, seção 4); Avisos ficam em gaveta até 1179 px. */
export function drawersFor(width: number): { subjects: boolean; notes: boolean; flags: boolean } {
  return { subjects: width < 900, notes: width < 720, flags: width < 1180 }
}
