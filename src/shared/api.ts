import type { Theme } from './theme'

/** O que a interface pode pedir ao processo principal. */
export interface Api {
  getTheme(): Promise<Theme>
  setTheme(theme: Theme): Promise<void>
}
