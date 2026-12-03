import { join } from 'node:path'
import type { EngineOptions } from './engine'

// Build de teste (`npm run build:e2e`) troca o motor pelo falso. O build do instalador deixa a constante `false`.
declare const __E2E__: boolean

/**
 * Onde está o whisper-server: na pasta `dist/engine` no desenvolvimento e em `resources/engine` no instalado
 * (spec, seção 13). O instalador ainda não traz o motor; isso fica com a release (#48).
 */
export function engineCommand(appRoot: string, packaged: boolean, resources: string): Pick<EngineOptions, 'command' | 'prefixArgs' | 'env'> {
  if (typeof __E2E__ !== 'undefined' && __E2E__) {
    return {
      command: process.execPath,
      prefixArgs: [join(appRoot, 'src/main/fixtures/fake-whisper.mjs')],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    }
  }
  const dir = packaged ? join(resources, 'engine') : join(appRoot, 'dist/engine')
  return { command: join(dir, 'whisper-server.exe') }
}
