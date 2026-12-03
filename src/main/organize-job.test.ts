import { describe, expect, it } from 'vitest'
import { OrganizeError } from './organize-call'
import { startJob } from './organize-job'

// Geração em andamento: acompanha o Assunto quando o app o renomeia; se for excluído, não há para onde gravar.
describe('Assunto de uma geração em andamento', () => {
  it('segue o Assunto renomeado pelo app', () => {
    const job = startJob('Saga')
    job.renamed('Saga', 'Saga 2')
    expect(job.subject()).toBe('Saga 2')
  })

  it('ignora renomeação de outro Assunto', () => {
    const job = startJob('Saga')
    job.renamed('Outro', 'X')
    expect(job.subject()).toBe('Saga')
  })

  it('excluído: não há Assunto para gravar, e a geração para sem gravar', () => {
    const job = startJob('Saga')
    job.removed('Saga')
    expect(job.subject()).toBeUndefined()
    expect(job.signal.aborted).toBe(true)
    expect((job.signal.reason as OrganizeError).kind).toBe('stopped')
  })

  it('renomear não para a geração', () => {
    const job = startJob('Saga')
    job.renamed('Saga', 'Saga 2')
    expect(job.signal.aborted).toBe(false)
    job.finish()
  })
})

describe('Parar a geração', () => {
  it('cancelar aborta com a frase de cancelamento, sem gravar', () => {
    const job = startJob('Saga')
    job.cancel()
    expect(job.signal.aborted).toBe(true)
    expect(job.signal.reason).toMatchObject({ kind: 'stopped', message: 'Cancelled. Nothing was saved.' })
  })

  it('cancelar de novo não muda o motivo', () => {
    const job = startJob('Saga')
    job.cancel()
    const first = job.signal.reason
    job.cancel()
    expect(job.signal.reason).toBe(first)
  })

  it('prazo de 5 minutos: passou, para com a frase do prazo', async () => {
    const job = startJob('Saga', { timeoutMs: 10 })
    await new Promise((done) => setTimeout(done, 30))
    expect(job.signal.aborted).toBe(true)
    expect(job.signal.reason).toMatchObject({ kind: 'stopped', message: expect.stringContaining('5 minutes') })
  })

  it('terminada antes do prazo, cancelar já não faz efeito', () => {
    const job = startJob('Saga')
    job.finish()
    job.cancel()
    expect(job.signal.aborted).toBe(false)
  })
})

describe('Depois de começar a troca, nada para a geração', () => {
  it('cancelar antes da troca: a troca nem começa', () => {
    const job = startJob('Saga')
    expect(job.cancel()).toBe(true)
    expect(job.beginCommit()).toBe(false)
  })

  it('começada a troca, cancelar é recusado e o prazo não corta', async () => {
    const job = startJob('Saga', { timeoutMs: 10 })
    expect(job.beginCommit()).toBe(true)
    expect(job.cancel()).toBe(false)
    await new Promise((done) => setTimeout(done, 30))
    expect(job.signal.aborted).toBe(false)
  })
})
