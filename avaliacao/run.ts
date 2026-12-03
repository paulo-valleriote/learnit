// Avaliação das gerações da Versão organizada e dos Slides (spec, seção 12). Script à mão, fora do CI: roda os casos de
// avaliacao/casos (e de uma pasta local ignorada pelo git) 3 vezes cada, pelas mesmas funções do app.
// Uso: npm run avaliacao -- (--falso <pasta> | --real) [--caso id,id] [--pasta <dir>] [--plano] [--sim]
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { createInterface } from 'node:readline/promises'
import { existsSync } from 'node:fs'
import { delimiter, isAbsolute, join, resolve } from 'node:path'
import { REAL_PROGRAM, type ClaudeProgram } from '../src/main/claude'
import { billedByApi, ORGANIZE_MODEL, organizeInput, SYSTEM_PROMPT } from '../src/main/organize'
import { OrganizeError, runGeneration as runOrganize, type OrganizeCall } from '../src/main/organize-call'
import { buildSlides, SLIDE_SCHEMA, SLIDES_SCHEMA, SLIDES_SYSTEM_PROMPT } from '../src/main/slides'
import { produceSlides } from '../src/main/slides-run'
import { SLIDE_RETRIES, SLIDES_MAX_EXPLAIN, SLIDES_WORD_LIMIT } from '../src/shared/slides'
import { type Caso, type DadosSlides, julgar, type Nota } from './julgar'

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

/** Parada do script por uso extra: nada mais é chamado. */
class UsoExtra extends Error {}

/** Chamadas por execução, no máximo: Organizar roda uma vez; Slides repete o conjunto (2) e cada diagrama (até 2). */
const chamadasMax = (caso: Caso) => (caso.geracao === 'slides' ? 2 + SLIDE_RETRIES * SLIDES_MAX_EXPLAIN : 1)
const promptDo = (caso: Caso) => (caso.geracao === 'slides' ? SLIDES_SYSTEM_PROMPT : SYSTEM_PROMPT)

/** Lê e valida um caso; as Notas saem em ordem cronológica, e o número de cada uma é a posição (1, 2, ...). */
function lerCaso(texto: string, origem: string): Caso {
  const c = JSON.parse(texto) as Partial<Caso>
  if (!c.id || !c.assunto || !c.idioma || !Array.isArray(c.notas) || !c.notas.length || !Array.isArray(c.falhas) ||
    !Array.isArray(c.proibidos) || (c.recusa !== 'nenhuma' && c.recusa !== 'omitida') ||
    (c.geracao !== undefined && c.geracao !== 'organizada' && c.geracao !== 'slides')) {
    throw new Error(`caso inválido: ${origem}`)
  }
  const notas = [...(c.notas as Nota[])].sort((a, b) => Date.parse(a.criada) - Date.parse(b.criada))
  const caso = { ...c, notas } as Caso
  const palavras = notas.reduce((total, nota) => total + `${nota.titulo} ${nota.corpo}`.split(/\s+/).filter(Boolean).length, 0)
  if (caso.geracao === 'slides' && palavras > SLIDES_WORD_LIMIT) throw new Error(`caso de Slides acima de ${SLIDES_WORD_LIMIT} palavras: ${origem}`)
  return caso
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

/** Notas do caso na forma que o app manda (número pela posição, na ordem cronológica). */
const notasDo = (caso: Caso) => caso.notas.map((nota, i) => ({ n: i + 1, title: nota.titulo, created: nota.criada, body: nota.corpo }))

/** Programa do `claude`: o real (só com --real) ou o falso (--falso), que responde o arquivo do tipo de caso. */
function programaDo(): { program: ClaudeProgram; envDo: (caso: Caso) => NodeJS.ProcessEnv } {
  if (real) {
    // Variáveis de uma sessão do Claude Code que esteja rodando o script não podem influir na chamada.
    const env = Object.fromEntries(Object.entries(process.env).filter(([nome]) => !/^CLAUDE(CODE$|_)/.test(nome)))
    if (process.platform === 'win32') return { program: REAL_PROGRAM, envDo: () => env }
    // Fora do Windows (WSL) o executável se chama `claude`; só entradas absolutas do PATH, como no app.
    const locate = () => (env.PATH ?? '').split(delimiter).filter(isAbsolute).map((dir) => join(dir, 'claude')).find((c) => existsSync(c))
    return { program: { locate, command: REAL_PROGRAM.command }, envDo: () => env }
  }
  const pasta = resolve(falso!)
  return {
    program: {
      locate: () => join(process.cwd(), FAKE),
      command: (file, argv, env) => ({ file: process.execPath, args: [file, ...argv], env }),
    },
    envDo: (caso) => ({
      ...process.env,
      FAKE_CLAUDE_OUTPUT: join(pasta, caso.geracao === 'slides' ? 'slides.json' : 'organizada.json'),
    }),
  }
}

/** Uma execução de Organizar: uma chamada, julgada depois. Uso extra para a parada. */
async function executaOrganizada(caso: Caso, program: ClaudeProgram, env: NodeJS.ProcessEnv, signal: AbortSignal) {
  const chamada = await runOrganize({ program, env, input: organizeInput(caso.assunto, notasDo(caso)), signal })
  if (chamada.usage.overage) throw new UsoExtra()
  return { saida: chamada.value, segundos: chamada.seconds, dados: {}, arquivos: undefined }
}

/**
 * Uma execução de Slides pelo caminho do app: conjunto, repetição do que não passa e desenho. `bruto` é o conjunto como
 * o modelo devolveu (também quando o assunto é recusado, caso em que o app não gera nada).
 */
async function executaSlides(caso: Caso, program: ClaudeProgram, env: NodeJS.ProcessEnv, signal: AbortSignal) {
  const notas = notasDo(caso)
  const comum = { program, env, signal, model: ORGANIZE_MODEL, system: SLIDES_SYSTEM_PROMPT }
  const chamar = async (input: string, schema: object): Promise<OrganizeCall> => {
    const out = await runOrganize({ ...comum, input, schema })
    if (out.usage.overage) throw new UsoExtra()
    return out
  }
  const inicio = Date.now()
  let bruto: unknown
  let repeticoes = 0
  try {
    const { result, slides } = await produceSlides({
      notes: notas,
      subject: caso.assunto,
      count: notas.length,
      call: async () => {
        const out = await chamar(organizeInput(caso.assunto, notas), SLIDES_SCHEMA)
        bruto = out.value
        return out
      },
      redo: (input) => {
        repeticoes++
        return chamar(input, SLIDE_SCHEMA)
      },
    })
    const svgsInvalidos = slides.filter((s) => s.result.tipo === 'diagrama' && !s.svg).length
    const built = buildSlides({
      generated: new Date().toISOString(),
      model: ORGANIZE_MODEL,
      sources: notas.map((nota) => ({ n: nota.n, file: `nota-${nota.n}.md`, hash: '' })),
      idioma: result.idioma,
      recusa: result.recusa,
      slides,
      flags: result.avisos,
    })
    const dados: DadosSlides = { svgsInvalidos, repeticoes }
    return { saida: result, segundos: (Date.now() - inicio) / 1000, dados, arquivos: built }
  } catch (error) {
    // Assunto recusado: o app não gera; o julgamento vê o conjunto recusado.
    if (error instanceof OrganizeError && error.kind === 'refused') {
      return { saida: bruto, segundos: (Date.now() - inicio) / 1000, dados: { repeticoes }, arquivos: undefined }
    }
    throw error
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

/** Tokens de entrada aproximados (caracteres / 4) de uma chamada do caso: prompt e Notas. */
const tokensDaChamada = (caso: Caso) => Math.ceil((promptDo(caso).length + organizeInput(caso.assunto, notasDo(caso)).length) / 4)

async function main(): Promise<number> {
  if (!real && !falso) {
    console.error('Escolha a fonte: --falso <pasta> (sem gastar; com organizada.json e slides.json) ou --real (chama o claude da pessoa).')
    return 2
  }
  if (real && billedByApi(process.env)) {
    console.error('Há variável de API no ambiente: a chamada seria cobrada na conta de API. Parei sem chamar.')
    return 2
  }
  const casos = await carregarCasos()
  // Mínimo: uma chamada por execução. Máximo: conta as repetições de cada caso (Slides: conjunto e diagramas).
  const minimo = casos.length * EXECUCOES
  const maximo = casos.reduce((total, caso) => total + EXECUCOES * chamadasMax(caso), 0)
  const tokensMin = casos.reduce((total, caso) => total + EXECUCOES * tokensDaChamada(caso), 0)
  const tokensMax = casos.reduce((total, caso) => total + EXECUCOES * chamadasMax(caso) * tokensDaChamada(caso), 0)
  console.log(`Modelo ${ORGANIZE_MODEL} (--effort low), ${real ? 'claude real' : 'claude falso'}.`)
  console.log(`${casos.length} casos x ${EXECUCOES} execuções: entre ${minimo} e ${maximo} chamadas (máximo conta repetições de slide).`)
  console.log(`Tokens de entrada, aprox. (caracteres / 4): entre ${tokensMin} e ${tokensMax}.`)
  for (const caso of casos) {
    const tipo = caso.geracao ?? 'organizada'
    console.log(`  - ${caso.id} (${tipo}, ${caso.idioma}, ${caso.notas.length} Notas, até ${EXECUCOES * chamadasMax(caso)} chamadas)`)
  }
  if (plano) return 0
  if (!args.includes('--sim') && !(await confirmar())) return 0

  const { program, envDo } = programaDo()
  const pasta = join(PASTA_RESULTADOS, new Date().toISOString().replace(/[:.]/g, '-'))
  await mkdir(pasta, { recursive: true })
  const resumo: object[] = []
  let reprovados = 0
  for (const caso of casos) {
    const execucoes = []
    for (let n = 1; n <= EXECUCOES; n++) {
      let veredito
      let saida: unknown
      let segundos = 0
      let arquivos: ReturnType<typeof buildSlides> | undefined
      try {
        const env = envDo(caso)
        const signal = new AbortController().signal
        const chamada = caso.geracao === 'slides'
          ? await executaSlides(caso, program, env, signal)
          : await executaOrganizada(caso, program, env, signal)
        saida = chamada.saida
        segundos = chamada.segundos
        arquivos = chamada.arquivos
        veredito = julgar(caso, saida, segundos, chamada.dados)
      } catch (error) {
        if (error instanceof UsoExtra) {
          console.error('A resposta indica uso extra (cobrança à parte). Parei; nada mais foi chamado.')
          return 2
        }
        if (error instanceof OrganizeError && (error.kind === 'limit' || error.kind === 'stopped')) {
          console.error(`${error.message} Parei; nada mais foi chamado.`)
          return 2
        }
        const criterio = error instanceof OrganizeError && error.kind === 'broken' ? 'schema' : 'chamada'
        veredito = { reprovas: [criterio], achadas: [], perdidas: caso.falhas.map((f) => f.id), anotacoes: [String(error)] }
      }
      const base = join(pasta, `${caso.id}-${n}`)
      await writeFile(`${base}.json`, JSON.stringify({ caso: caso.id, execucao: n, segundos, saida }, null, 2))
      if (arquivos) {
        // Slides: o conjunto e os .svg, para ler o visual à mão (abrir no navegador).
        await mkdir(base, { recursive: true })
        await writeFile(join(base, 'slides.json'), arquivos.json)
        for (const [file, svg] of Object.entries(arquivos.svgs)) await writeFile(join(base, file), svg)
      }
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
