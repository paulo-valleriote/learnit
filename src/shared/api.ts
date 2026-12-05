import type { Theme } from './theme'
import type { NoteChange, OrganizedDoc } from './organized'
import type { SlidesDoc } from './slides'

export interface NoteInfo {
  file: string
  title: string
  /** ISO 8601 */
  created: string
  /** Começo do texto, para a lista; ausente se a Nota está vazia ou não abre. */
  preview?: string
  /** Motivo de a Nota não abrir; ausente se abre. */
  unreadable?: string
}

export interface FolderState {
  /** Ausente no primeiro uso. */
  folder?: string
  suggested: string
  /** A pasta raiz sumiu: a interface mostra a tela de pasta indisponível. */
  missing?: boolean
}

/** `changed`: o arquivo mudou por fora desde o último texto visto; `gone`: sumiu. Nada é gravado nesses casos. */
export type SaveOutcome = 'saved' | 'changed' | 'gone'

/** Estado do modelo de transcrição; `received` e `total` em bytes. */
export interface ModelState {
  status: 'missing' | 'partial' | 'downloading' | 'ready'
  received: number
  total: number
  /** Frase pronta para a pessoa, do último download que falhou. */
  error?: string
}

/** Aviso de versão nova; `url` é montado pelo processo principal a partir da versão validada. */
export interface UpdateState {
  enabled: boolean
  notice?: { version: string; url: string }
}

/** Resposta ao "Check for updates". */
export type ManualCheck = { status: 'current' } | { status: 'failed' } | { status: 'available'; version: string; url: string }

/** Motivo de o Ditado parar sem a pessoa pedir: o Windows suspendeu ou bloqueou. */
export type DictationInterrupt = 'suspend' | 'lock'

/** Estado do Claude Code; `command` é o que a pessoa copia para resolver (ausente se está pronto). */
export interface ClaudeState {
  status: 'missing' | 'outdated' | 'logged-out' | 'ready' | 'broken'
  version?: string
  minimum: string
  command?: string
}

/** Estado de uma geração (Versão organizada ou Slides) no Assunto: `doc` ausente se ainda não foi gerada. */
export interface GeneratedState<D> {
  notes: number
  /** Há key de API no ambiente: a chamada é cobrada na conta de API da pessoa. */
  billedByKey: boolean
  consented: boolean
  doc?: D
  /** Palavras de todas as Notas legíveis do Assunto (o teto depende do tipo). */
  words: number
  /** Nota ilegível no Assunto: bloqueia a geração. */
  unreadable?: { title: string; reason: string }
  /** Mudanças das Notas desde a geração; `unknown` quando não dá para conferir (sem hash ou arquivo quebrado). Ausente sem doc. */
  outdated?: NoteChange[] | 'unknown'
  /** Quantidade de Avisos do doc (0 sem doc). */
  flags: number
  /** Saída pronta que não entrou (a Lixeira falhou): "Try again" a salva sem gerar de novo. */
  pending?: boolean
  /** Outra geração (de outro Assunto ou tipo) tem saída pronta sem entrar: a geração fica parada até ela ser salva. */
  pendingIn?: string
  /** Frase da última tentativa deste Assunto que não gravou (erro ou cancelamento). */
  failure?: string
}

export type OrganizeState = GeneratedState<OrganizedDoc>
export type SlidesState = GeneratedState<SlidesDoc>

/** Páginas de SVG já conferidas, na ordem de apresentação. */
export interface SlidePages {
  pages: string[]
  skipped: number
}

/** Geração em andamento, para a barra inferior e o fechamento do app. */
export interface OrganizeRun {
  subject: string
  /** Instante de início (ms desde a época). */
  started: number
  kind: 'organize' | 'slides'
}

/** Resultado de uma geração que terminou e foi gravada. */
export interface OrganizeOutcome {
  doc: OrganizedDoc
  seconds: number
  fiveHour?: number
  sevenDay?: number
  overage: boolean
}

export interface SlidesOutcome extends Omit<OrganizeOutcome, 'doc'> {
  doc: SlidesDoc
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string }

/** O que a interface pode pedir ao processo principal. */
export interface Api {
  getTheme(): Promise<Theme>
  setTheme(theme: Theme): Promise<void>
  getFolder(): Promise<FolderState>
  /** Abre o seletor do Windows; `undefined` se a pessoa desistir. */
  chooseFolder(): Promise<string | undefined>
  /** Passa a usar a última pasta escolhida, ou a sugerida. */
  confirmFolder(): Promise<string>
  listSubjects(): Promise<string[]>
  createSubject(name: string): Promise<string>
  listNotes(subject: string): Promise<NoteInfo[]>
  createNote(subject: string): Promise<NoteInfo>
  readNote(subject: string, file: string): Promise<string>
  /** Grava o texto da Nota aberta como `<título> (conflict).md`; devolve o nome. */
  conflictNote(subject: string, title: string, created: string, body: string): Promise<string>
  /** Mostra a Nota no Explorer. */
  revealNote(subject: string, file: string): Promise<void>
  copyText(text: string): Promise<void>
  /** Abre no navegador só se for `http(s)`; o processo principal confere. */
  openLink(url: string): Promise<void>
  /** Avisa quando a pasta raiz muda ou some; `missing` diz se sumiu. */
  onFolderChange(listener: (missing: boolean) => void): () => void
  /** A janela vai fechar: a interface confere se há texto não salvo. */
  onClosing(listener: () => void): () => void
  closeWindow(): Promise<void>
  /** Abre a pasta de diagnóstico no Explorer. */
  openLogsFolder(): Promise<void>
  getModel(): Promise<ModelState>
  /** Começa (ou retoma) o download; o andamento chega por `onModelChange`. */
  startModel(): Promise<void>
  /** Para o download e guarda o que já baixou, para retomar depois. */
  cancelModel(): Promise<void>
  onModelChange(listener: (state: ModelState) => void): () => void
  /** Id do microfone escolhido; ausente = padrão do Windows. */
  getMicrophone(): Promise<string | undefined>
  setMicrophone(id: string | undefined): Promise<void>
  /** Ganho do microfone no Ditado, em dB. */
  getMicGain(): Promise<number>
  setMicGain(gain: number): Promise<void>
  /** Sobe o motor de transcrição (se preciso) e espera o aquecimento. Exige o modelo baixado. */
  ensureEngine(): Promise<void>
  /** WAV de um trecho, em memória; devolve o texto. */
  transcribe(wav: Uint8Array): Promise<string>
  /** Estado do Claude Code, guardado no processo principal; a primeira leitura faz a busca. */
  getClaude(): Promise<ClaudeState>
  /** Refaz a busca ("Check again"); o resultado chega a todas as telas por `onClaudeChange`. */
  checkClaude(): Promise<void>
  onClaudeChange(listener: (state: ClaudeState) => void): () => void
  onDictationInterrupt(listener: (reason: DictationInterrupt) => void): () => void
  /** Estado de Organizar no Assunto. */
  getOrganized(subject: string): Promise<OrganizeState>
  /** Confirma o aviso de privacidade (uma vez). */
  consentOrganize(): Promise<void>
  /** Gera a Versão organizada do Assunto e grava o arquivo. */
  organize(subject: string): Promise<OrganizeOutcome>
  /** Para a geração em andamento: nada é gravado. */
  cancelOrganize(): Promise<void>
  /** Salva a Versão pronta que a Lixeira não deixou entrar ("Try again"), sem gerar de novo. */
  saveOrganized(): Promise<void>
  getOrganizeRun(): Promise<OrganizeRun | undefined>
  onOrganizeRun(listener: (run: OrganizeRun | undefined) => void): () => void
  /** Aviso de versão nova e se a verificação está ligada. */
  getUpdates(): Promise<UpdateState>
  setUpdates(enabled: boolean): Promise<void>
  /** Consulta já, a pedido da pessoa. */
  checkUpdates(): Promise<ManualCheck>
  onUpdatesChange(listener: (state: UpdateState) => void): () => void
  /** Estado dos Slides no Assunto. */
  getSlides(subject: string): Promise<SlidesState>
  /** Gera os Slides do Assunto e grava a pasta. */
  generateSlides(subject: string): Promise<SlidesOutcome>
  /** Salva os Slides prontos que a Lixeira não deixou entrar. */
  saveSlides(): Promise<void>
  /** Páginas da apresentação e do PDF (slides válidos; revisão em duas), e quantos slides inválidos ficaram de fora. */
  slidePages(subject: string): Promise<SlidePages>
  /** Pergunta onde salvar e grava o PDF; `canceled` se a pessoa desistir do diálogo. */
  exportSlides(subject: string): Promise<{ saved: string } | { canceled: true }>
  // Síncronas: têm de terminar antes de a janela fechar, e em ordem.
  saveNote(subject: string, file: string, body: string, seen: string): Result<SaveOutcome>
  renameNote(subject: string, file: string, title: string): Result<string>
  moveNote(subject: string, file: string, target: string): Result<string>
  /** Apaga a Nota recém-criada que continua sem texto; `false` se havia algo nela. */
  discardNote(subject: string, file: string): Result<boolean>
  renameSubject(subject: string, name: string): Result<string>
  // Só pela Lixeira.
  deleteNote(subject: string, file: string): Promise<void>
  deleteSubject(subject: string): Promise<void>
}
