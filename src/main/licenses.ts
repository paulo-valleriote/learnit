import { join } from 'node:path'

/** Arquivo gerado no build por scripts/third-party-notices.mjs (abre pelo item Licenses do menu Help). */
export function licensesFile(packaged: boolean, resources: string, appRoot: string): string {
  return packaged ? join(resources, 'THIRD_PARTY_NOTICES.md') : join(appRoot, 'dist/THIRD_PARTY_NOTICES.md')
}
