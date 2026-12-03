import { join } from 'node:path'

/** Arquivo .txt gerado no build por scripts/third-party-notices.mjs: abre em qualquer PC, sem app associado a .md (item Licenses do menu Help). */
export function licensesFile(packaged: boolean, resources: string, appRoot: string): string {
  return packaged ? join(resources, 'THIRD_PARTY_NOTICES.txt') : join(appRoot, 'dist/THIRD_PARTY_NOTICES.txt')
}
