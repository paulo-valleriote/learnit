/** Quais colunas viram gaveta na largura da janela (spec, seção 4). */
export function drawersFor(width: number): { subjects: boolean; notes: boolean } {
  return { subjects: width < 900, notes: width < 720 }
}
