import { describe, expect, it } from 'vitest'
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

  it('excluído: não há Assunto para gravar', () => {
    const job = startJob('Saga')
    job.removed('Saga')
    expect(job.subject()).toBeUndefined()
  })
})
