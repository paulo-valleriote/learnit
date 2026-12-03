import { existsSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

// Nenhum teste roda um Claude Code de verdade: o PATH perde as pastas que têm claude.exe e o USERPROFILE
// aponta para uma pasta vazia, então a busca do app não acha nada (a não ser o falso, se algum teste pedir).
const home = mkdtempSync(join(tmpdir(), 'learnit-e2e-home-'))
// O Windows resolve Documents a partir do USERPROFILE e falha se a pasta não existir.
mkdirSync(join(home, 'Documents'))

export function hermeticEnv(): Record<string, string> {
  const path = (process.env.PATH ?? '')
    .split(delimiter)
    .filter((dir) => dir && !existsSync(join(dir.trim().replace(/^"(.*)"$/, '$1'), 'claude.exe')))
  return { ...(process.env as Record<string, string>), PATH: path.join(delimiter), USERPROFILE: home }
}
