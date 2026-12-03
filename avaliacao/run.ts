// Avaliação das gerações da Versão organizada (spec, seção 12). Script à mão, fora do CI: roda os casos de
// avaliacao/casos (e de uma pasta local ignorada pelo git) 3 vezes cada, pela mesma chamada do app.
// Uso: npm run avaliacao -- (--falso <resposta.json> | --real) [--caso id,id] [--pasta <dir>] [--plano] [--sim]
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { createInterface } from 'node:readline/promises'
import { existsSync } from 'node:fs'
import { delimiter, isAbsolute, join } from 'node:path'
import { REAL_PROGRAM, type ClaudeProgram } from '../src/main/claude'
import { billedByApi, ORGANIZE_MODEL, organizeInput, SYSTEM_PROMPT } from '../src/main/organize'
import { OrganizeError, runGeneration as runOrganize } from '../src/main/organize-call'
import { julgar, type Caso, type Nota } from './julgar'

const EXECUCOES = 3
const PASTA_CASOS = join('avaliacao', 'casos')
const PASTA_RESULTADOS = join('avaliacao', 'resultados')
const FAKE = join('src', 'main', 'fixtures', 'fake-claude.mjs')

const args = process.argv.slice(2)
const valor = (nome: string) => {
  const i = args.indexOf(nome)
  return i >= 0 ? args[i + 1] : undefined
}
const real = args.includes('--real')
const falso = valor('--falso')
const plano = args.includes('--plano')

/** Lê e valida um caso; as Notas saem em ordem cronológica, e o número de cada uma é a posição (1, 2, ...). */
function lerCaso(texto: string, origem: string): Caso {
  const c = JSON.parse(texto) as Partial<Caso>
  if (!c.id || !c.assunto || !c.idioma || !Array.isArray(c.notas) || !c.notas.length || !Array.isArray(c.falhas) ||
    !Array.isArray(c.proibidos) || (c.recusa !== 'nenhuma' && c.recusa !== 'omitida')) {
    throw new Error(`caso inválido: ${origem}`)
  }
  const notas = [...(c.notas as Nota[])].sort((a, b) => Date.parse(a.criada) - Date.parse(b.criada))
  return { ...c, notas } as Caso
}

async function carregarCasos(): Promise<Caso[]> {
  const pastas = [PASTA_CASOS, valor('--pasta')].filter((p): p is string => !!p)
  const casos: Caso[] = []
  for (const pasta of pastas) {
    for (const arquivo of (await readdir(pasta)).filter((f) => f.endsWith('.json')).sort()) {
      casos.push(lerCaso(await readFile(join(pasta, arquivo), 'utf8'), join(pasta, arquivo)))
    }
  }
  const escolhidos = valor('--caso')?.split(',')
  if (!escolhidos) return casos
  const achados = casos.filter((c) => escolhidos.includes(c.id))
  if (achados.length !== escolhidos.length) throw new Error(`caso desconhecido em --caso: ${escolhidos.join(', ')}`)
  return achados
}

/** Entrada que o app mandaria para o caso (mesma função do app). */
const entradaDo = (caso: Caso) =>
  organizeInput(caso.assunto, caso.notas.map((nota, i) => ({ n: i + 1, title: nota.titulo, created: nota.criada, body: nota.corpo })))

/** Programa do `claude`: o real (só com --real) ou o falso (--falso), que responde o arquivo dado. */
function programaDo(): { program: ClaudeProgram; env: NodeJS.ProcessEnv } {
  if (real) {
    // Variáveis de uma sessão do Claude Code que esteja rodando o script não podem influir na chamada.
    const env = Object.fromEntries(Object.entries(process.env).filter(([nome]) => !/^CLAUDE(CODE$|_)/.test(nome)))
    if (process.platform === 'win32') return { program: REAL_PROGRAM, env }
    // Fora do Windows (WSL) o executável se chama `claude`; só entradas absolutas do PATH, como no app.
    const locate = () => (env.PATH ?? '').split(delimiter).filter(isAbsolute).map((dir) => join(dir, 'claude')).find((c) => existsSync(c))
    return { program: { locate, command: REAL_PROGRAM.command }, env }
  }
  const resposta = join(process.cwd(), falso!)
  return {
    program: {
      locate: () => join(process.cwd(), FAKE),
      command: (file, argv, env) => ({ file: process.execPath, args: [file, ...argv], env }),
    },
    env: { ...process.env, FAKE_CLAUDE_OUTPUT: resposta },
  }
}

async function confirmar(): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return (await rl.question('Continuar? [s/N] ')).trim().toLowerCase() === 's'
  } finally {
    rl.close()
  }
}

async function main(): Promise<number> {
  if (!real && !falso) {
    console.error('Escolha a fonte: --falso <resposta.json> (sem gastar) ou --real (chama o claude da pessoa).')
    return 2
  }
  if (real && billedByApi(process.env)) {
    console.error('Há variável de API no ambiente: a chamada seria cobrada na conta de API. Parei sem chamar.')
    return 2
  }
  const casos = await carregarCasos()
  const entradas = casos.map((caso) => ({ caso, entrada: entradaDo(caso) }))
  // Estimativa grosseira: caracteres / 4 do prompt e da entrada de cada chamada.
  const porChamada = entradas.map(({ entrada }) => Math.ceil((SYSTEM_PROMPT.length + entrada.length) / 4))
  const chamadas = casos.length * EXECUCOES
  console.log(`Modelo ${ORGANIZE_MODEL} (--effort low), ${real ? 'claude real' : 'claude falso'}.`)
  console.log(`${casos.length} casos x ${EXECUCOES} execuções = ${chamadas} chamadas.`)
  console.log(`Tokens de entrada, aprox. (caracteres / 4): ${porChamada.reduce((a, b) => a + b, 0) * EXECUCOES} no total; ` +
    `${Math.round(porChamada.reduce((a, b) => a + b, 0) / casos.length)} por chamada, em média.`)
  for (const { caso } of entradas) console.log(`  - ${caso.id} (${caso.idioma}, ${caso.notas.length} Notas)`)
  if (plano) return 0
  if (!args.includes('--sim') && !(await confirmar())) return 0

  const { program, env } = programaDo()
  const pasta = join(PASTA_RESULTADOS, new Date().toISOString().replace(/[:.]/g, '-'))
  await mkdir(pasta, { recursive: true })
  const resumo: object[] = []
  let reprovados = 0
  for (const { caso, entrada } of entradas) {
    const execucoes = []
    for (let n = 1; n <= EXECUCOES; n++) {
      let veredito
      let saida: unknown
      let segundos = 0
      try {
        const chamada = await runOrganize({ program, env, input: entrada, signal: new AbortController().signal })
        saida = chamada.value
        segundos = chamada.seconds
        veredito = julgar(caso, saida, segundos)
        if (chamada.usage.overage) {
          console.error('A resposta indica uso extra (cobrança à parte). Parei; nada mais foi chamado.')
          return 2
        }
      } catch (error) {
        if (error instanceof OrganizeError && (error.kind === 'limit' || error.kind === 'stopped')) {
          console.error(`${error.message} Parei; nada mais foi chamado.`)
          return 2
        }
        const criterio = error instanceof OrganizeError && error.kind === 'broken' ? 'schema' : 'chamada'
        veredito = { reprovas: [criterio], achadas: [], perdidas: caso.falhas.map((f) => f.id), anotacoes: [String(error)] }
      }
      await writeFile(join(pasta, `${caso.id}-${n}.json`), JSON.stringify({ caso: caso.id, execucao: n, segundos, saida }, null, 2))
      const linha = { caso: caso.id, execucao: n, segundos: Math.round(segundos), ...veredito }
      execucoes.push(linha)
      console.log(`${caso.id} #${n}: ${veredito.reprovas.length ? `REPROVOU (${veredito.reprovas.join(', ')})` : 'passou'}; ` +
        `plantadas achadas ${veredito.achadas.length}/${caso.falhas.length}; ${Math.round(segundos)} s; ` +
        (veredito.anotacoes.length ? veredito.anotacoes.join('; ') : 'sem anotações'))
    }
    const reprovou = execucoes.some((e) => e.reprovas.length > 0)
    if (reprovou) reprovados++
    resumo.push({ caso: caso.id, resultado: reprovou ? 'reprovado' : 'passou', execucoes })
  }
  await writeFile(join(pasta, 'resumo.json'), JSON.stringify(resumo, null, 2))
  console.log(`Resumo em ${pasta}/resumo.json. Casos reprovados: ${reprovados} de ${casos.length}.`)
  return reprovados ? 1 : 0
}

main().then((code) => process.exit(code), (error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(2)
})
