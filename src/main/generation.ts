// Gerações do Assunto (spec, seções 7, 8 e 9): Versão organizada e Slides usam o mesmo ciclo de vida. Uma geração por
// vez no app, cancelável, com prazo; a saída é montada numa pasta temporária e só troca a anterior quando completa
// (a anterior vai para a Lixeira). Se a Lixeira falha, a montada fica pendente para "Try again". Renomear segue o
// Assunto; excluir para sem gravar nada. O que muda por tipo está em KINDS.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { ClaudeProgram } from './claude'
import type { ClaudeState, OrganizeOutcome, OrganizeRun, OrganizeState, SlidesOutcome, SlidesState } from '../shared/api'
import { ORGANIZE_MODEL, billedByApi, chronological, hashNote, organizeBlock, organizeInput, parseOrganized, renderOrganized, type NoteText } from './organize'
import { ORGANIZE_TIMEOUT_MS, startJob } from './organize-job'
import { OrganizeError, runGeneration, type OrganizeCall } from './organize-call'
import { organizeChecked } from './organize-run'
import { commitGenerated, discardStaged, GENERATED_DIR } from './generated-file'
import { ORGANIZED_ENTRY, ORGANIZED_FILE, readOrganized, stageOrganized } from './organized-file'
import { listNotes, readNote, subjectPath } from './notes'
import { outdatedOf } from './outdated'
import { SLIDES_ENTRY, SLIDES_FOLDER, readSlides, slidesFromJson, stageSlides } from './slides-file'
import { buildSlides, SLIDE_SCHEMA, SLIDES_SCHEMA, SLIDES_SYSTEM_PROMPT } from './slides'
import { produceSlides } from './slides-run'
import { SLIDES_WORD_LIMIT, type SlidesDoc } from '../shared/slides'
import { WORD_LIMIT, type OrganizedDoc } from '../shared/organized'

export type GenerationKind = 'organize' | 'slides'

export const SLIDES_TIMEOUT_MS = 4 * 60 * 1000

/** Frase para a pessoa, com o próximo passo: o comando que o estado indica, e "Check again". */
export const notReady = (state: ClaudeState): string =>
  `Claude Code is not ready. ${state.command ? `Run ${state.command}, then press Check again.` : 'Press Check again.'}`

/** Nota lida para a geração: número, título, data, texto e o hash do conteúdo (o que o arquivo guarda). */
interface Source extends NoteText {
  file: string
  hash: string
}

/** Saída pronta: `stage` monta na pasta temporária do Assunto (o nome final é o que o Assunto tem no momento). */
interface Made {
  stage(root: string, subject: string): string
  doc: OrganizedDoc | SlidesDoc
  call: OrganizeCall
}

interface Context {
  subject: string
  notes: Source[]
  program: ClaudeProgram
  env: NodeJS.ProcessEnv
  signal: AbortSignal
}

interface Kind {
  /** Nome da entrada final em `_generated/` e a definição da montagem completa (abertura). */
  entry: string
  entryDef: { name: string; complete(path: string): boolean }
  timeoutMs: number
  wordLimit: number
  /** Frase de bloqueio, como "Not organized" ou "Not generated". */
  verb: string
  read(root: string, subject: string): OrganizedDoc | SlidesDoc | undefined
  generate(context: Context): Promise<Made>
}

const KINDS: Record<GenerationKind, Kind> = {
  organize: {
    entry: ORGANIZED_FILE,
    entryDef: ORGANIZED_ENTRY,
    timeoutMs: ORGANIZE_TIMEOUT_MS,
    wordLimit: WORD_LIMIT,
    verb: 'Not organized',
    read: readOrganized,
    async generate({ notes, program, env, signal, subject }) {
      const { result, call } = await organizeChecked({
        count: notes.length,
        call: () => runGeneration({ program, env, input: organizeInput(subject, notes), signal }),
      })
      const sources = notes.map(({ n, file, hash }) => ({ n, file, hash }))
      const content = renderOrganized({ generated: new Date().toISOString(), model: ORGANIZE_MODEL, sources, result })
      return { stage: (root, target) => stageOrganized(root, target, content), doc: parseOrganized(content), call }
    },
  },
  slides: {
    entry: SLIDES_FOLDER,
    entryDef: SLIDES_ENTRY,
    timeoutMs: SLIDES_TIMEOUT_MS,
    wordLimit: SLIDES_WORD_LIMIT,
    verb: 'Not generated',
    read: readSlides,
    async generate({ notes, program, env, signal, subject }) {
      const common = { program, env, signal, model: ORGANIZE_MODEL, system: SLIDES_SYSTEM_PROMPT }
      const { result, slides, call } = await produceSlides({
        notes,
        subject,
        count: notes.length,
        call: () => runGeneration({ ...common, input: organizeInput(subject, notes), schema: SLIDES_SCHEMA }),
        redo: (input) => runGeneration({ ...common, input, schema: SLIDE_SCHEMA }),
      })
      const built = buildSlides({
        generated: new Date().toISOString(),
        model: ORGANIZE_MODEL,
        sources: notes.map(({ n, file, hash }) => ({ n, file, hash })),
        idioma: result.idioma,
        recusa: result.recusa,
        slides,
        flags: result.avisos,
      })
      // A mesma leitura do disco, sem tocar no disco: é o que a interface mostra logo depois de gravar.
      const doc = slidesFromJson(built.json, (file) => built.svgs[file])
      return { stage: (root, target) => stageSlides(root, target, built), doc, call }
    },
  },
}

export interface GenerationDeps {
  root(): string
  /** O aviso de privacidade foi confirmado (vale para as duas gerações). */
  consented(): boolean
  /** Estado atual do Claude Code (o comando para resolver, se houver, vai para a mensagem). */
  claude(): Promise<ClaudeState>
  program: ClaudeProgram
  env: NodeJS.ProcessEnv
  trash(path: string): Promise<void>
  log(event: string, fields: Record<string, string>): void
  emit(run: OrganizeRun | undefined): void
}

/** Ciclo de vida compartilhado. Um por aplicativo: a instância guarda a geração em andamento e a pendência. */
export function createGenerations(deps: GenerationDeps) {
  let job: ReturnType<typeof startJob> | undefined
  let jobKind: GenerationKind = 'organize'
  let jobStarted = 0
  // Troca em curso (Lixeira e rename): renomear ou excluir Assunto espera.
  let committing = false
  // Saída pronta que a Lixeira não deixou entrar: "Try again" a salva sem gerar de novo.
  let pending: { kind: GenerationKind; subject: string; staged: string } | undefined
  // Motivo da última tentativa que não gravou, por Assunto.
  let failure: { subject: string; message: string } | undefined
  const GENERIC_FAILURE = "Couldn't save the generated version. Nothing was saved. Generate again."

  const emitRun = () =>
    deps.emit(job?.subject() ? { subject: job.subject()!, started: jobStarted, kind: jobKind } : undefined)
  const keepPending = (kind: GenerationKind, subject: string, staged: string) => {
    if (existsSync(join(subjectPath(deps.root(), subject), GENERATED_DIR, staged))) pending = { kind, subject, staged }
  }

  /** Estado de uma geração no Assunto (a interface lê; nada é gravado). */
  function state(kind: GenerationKind, subject: string): OrganizeState | SlidesState {
    const root = deps.root()
    const infos = listNotes(root, subject)
    const readable = infos.filter((note) => !note.unreadable)
    const blocked = infos.find((note) => note.unreadable)
    // Cada Nota é lida uma vez só. Nota que sumiu depois da listagem não derruba a leitura: sai da conta.
    const bodies = readable.flatMap((note) => {
      try {
        return [{ file: note.file, body: readNote(root, subject, note.file) }]
      } catch {
        return []
      }
    })
    const doc = KINDS[kind].read(root, subject)
    return {
      notes: infos.length,
      billedByKey: billedByApi(deps.env),
      consented: deps.consented(),
      doc,
      outdated: doc && outdatedOf(doc, bodies.map((note) => ({ file: note.file, hash: hashNote(note.body) }))),
      flags: doc?.flags.length ?? 0,
      words: organizeBlock(bodies).words,
      unreadable: blocked && { title: blocked.title, reason: blocked.unreadable! },
      pending: pending?.subject === subject && pending.kind === kind ? true : undefined,
      pendingIn: pending && !(pending.subject === subject && pending.kind === kind) ? pending.subject : undefined,
      failure: failure?.subject === subject ? failure.message : undefined,
    } as OrganizeState
  }

  async function run(kind: GenerationKind, subject: string): Promise<OrganizeOutcome | SlidesOutcome> {
    const spec = KINDS[kind]
    // Tudo até a reserva de `job` é síncrono: duas chamadas não passam ao mesmo tempo.
    if (job) throw new Error('Already generating. Wait for it to finish or cancel it.')
    if (committing) throw new Error('Wait: the generated version is being saved.')
    if (pending) throw new Error(`The new version of "${pending.subject}" is ready but not saved. Open it and try again.`)
    if (!deps.consented()) throw new Error('Confirm the privacy notice first.')
    // Da mais antiga para a mais nova; Nota ilegível bloqueia, porque não pode ficar de fora em silêncio.
    const infos = chronological(listNotes(deps.root(), subject))
    if (infos.length === 0) throw new Error('This subject has no notes yet.')
    const blocked = infos.find((note) => note.unreadable)
    if (blocked) throw new Error(`${spec.verb}: "${blocked.title}" cannot be read (${blocked.unreadable}).`)
    const notes: Source[] = infos.map((note, index) => {
      const body = readNote(deps.root(), subject, note.file)
      return { n: index + 1, title: note.title, created: note.created, body, file: note.file, hash: hashNote(body) }
    })
    const block = organizeBlock(notes)
    if (block.tooLong) {
      throw new Error(`${spec.verb}: ${block.words.toLocaleString('en-US')} words; the limit is ${spec.wordLimit.toLocaleString('en-US')}. Split the subject.`)
    }

    const current = startJob(subject, { timeoutMs: spec.timeoutMs })
    job = current
    jobKind = kind
    jobStarted = Date.now()
    failure = undefined
    emitRun()
    try {
      const claude = await deps.claude()
      if (claude.status !== 'ready') throw new Error(notReady(claude))
      const made = await spec.generate({ subject, notes, program: deps.program, env: deps.env, signal: current.signal })
      // Renomeado pelo app: o resultado vai para o nome novo; excluído: nada é gravado (a geração já parou).
      const target = current.subject()
      if (!target) throw new OrganizeError('stopped', 'The subject was deleted while generating. Nothing was saved.')
      const staged = made.stage(deps.root(), target)
      // Última chance de parar: depois de a anterior ir para a Lixeira, a troca termina.
      if (!current.beginCommit()) {
        discardStaged(deps.root(), target, staged)
        throw current.signal.reason as Error
      }
      committing = true
      try {
        await commitGenerated(deps.root(), target, staged, spec.entry, deps.trash)
      } catch (error) {
        keepPending(kind, target, staged)
        throw error
      } finally {
        committing = false
      }
      return { doc: made.doc as OrganizedDoc & SlidesDoc, seconds: made.call.seconds, ...made.call.usage } as OrganizeOutcome
    } catch (error) {
      const message = error instanceof OrganizeError ? error.message : GENERIC_FAILURE
      deps.log(`${kind}-failed`, { kind: error instanceof OrganizeError ? error.kind : 'error' })
      if (current.subject()) failure = { subject: current.subject()!, message }
      throw new Error(message)
    } finally {
      current.finish()
      job = undefined
      emitRun()
    }
  }

  return {
    run,
    state,
    /** Geração em andamento (para a barra e o fechamento). */
    current: (): OrganizeRun | undefined => (job?.subject() ? { subject: job.subject()!, started: jobStarted, kind: jobKind } : undefined),
    cancel(): void {
      // Já trocando: não há o que cancelar, e a pessoa é avisada em vez de achar que parou.
      if (job && !job.cancel() && !job.signal.aborted) throw new Error('Too late to cancel: the new version is being saved.')
    },
    /** Para a geração sem erro para a pessoa (fechar o app). */
    stopForQuit(): void {
      job?.cancel()
    },
    /** Salva a pronta que a Lixeira não deixou entrar. */
    async save(): Promise<void> {
      if (!pending) return
      const { kind, subject, staged } = pending
      committing = true
      try {
        await commitGenerated(deps.root(), subject, staged, KINDS[kind].entry, deps.trash)
        pending = undefined
        failure = undefined
      } catch (error) {
        if (!existsSync(join(subjectPath(deps.root(), subject), GENERATED_DIR, staged))) pending = undefined
        throw error
      } finally {
        committing = false
      }
    },
    busy: () => committing,
    renamed(from: string, to: string): void {
      job?.renamed(from, to)
      if (pending?.subject === from) pending.subject = to
      if (failure?.subject === from) failure = { ...failure, subject: to }
      emitRun()
    },
    removed(name: string): void {
      job?.removed(name)
      if (pending?.subject === name) pending = undefined
      if (failure?.subject === name) failure = undefined
    },
  }
}

export type Generations = ReturnType<typeof createGenerations>
