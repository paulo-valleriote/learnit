/** Piso da escala: abaixo disto é silêncio para o medidor. */
export const FLOOR_DB = -60

/** Amplitude linear (0 a 1) em dBFS, limitada à escala do medidor. */
export const dbfs = (amplitude: number) => Math.max(FLOOR_DB, Math.min(0, 20 * Math.log10(amplitude)))
