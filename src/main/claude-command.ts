// Qual `claude` o app chama. No build de teste (`__E2E__`) é o falso; no instalador, o `claude` da própria pessoa.
import { join } from 'node:path'
import { REAL_PROGRAM, type ClaudeProgram } from './claude'

// Mesma constante do motor (engine-command.ts): o build de teste troca a constante por `true`.
declare const __E2E__: boolean

// Só com `LEARNIT_FAKE_CLAUDE=1`: os outros testes de ponta a ponta seguem sem Claude Code, como numa máquina sem ele.
export function claudeProgram(appRoot: string, env: NodeJS.ProcessEnv = process.env): ClaudeProgram {
  if (typeof __E2E__ !== 'undefined' && __E2E__ && env.LEARNIT_FAKE_CLAUDE === '1') {
    const fake = join(appRoot, 'src/main/fixtures/fake-claude.mjs')
    return {
      locate: () => fake,
      command: (file, args, env) => ({ file: process.execPath, args: [file, ...args], env: { ...env, ELECTRON_RUN_AS_NODE: '1' } }),
    }
  }
  return REAL_PROGRAM
}
