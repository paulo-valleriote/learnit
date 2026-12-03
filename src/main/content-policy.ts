// Política de conteúdo impróprio (spec, seção 7): uma regra só, usada no prompt de Organizar (e no de Slides, quando existir).
// Sem segunda chamada e sem lista de palavras: o próprio modelo decide e o campo `recusa` do schema registra o motivo.

/** Trecho do prompt: quando recusar, como o motivo sai e o que continua permitido. */
export const CONTENT_POLICY = `Recusa: se o pedido inteiro for material sexualmente explícito ou instruções operacionais para produzir, comprar ou vender produtos ilícitos ou cometer crimes, não produza a Versão organizada: deixe "secoes" e "avisos" vazios e explique o motivo em "recusa". Se só um trecho for assim, omita esse trecho, produza o resto e explique o motivo em "recusa". O assunto em si é permitido (Direito Penal, farmacologia, história, educação sexual, segurança da informação). Sem recusa, "recusa" é texto vazio.`
