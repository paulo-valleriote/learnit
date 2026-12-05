/** Ganho do microfone no Ditado, em dB, aplicado por software antes do corte em trechos. */
export const MIC_GAIN_DEFAULT = 6
export const MIC_GAIN_MAX = 24

export const isMicGain = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && value <= MIC_GAIN_MAX
