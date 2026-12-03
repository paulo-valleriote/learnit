import { describe, expect, it } from 'vitest'
import { createOrderedQueue } from './queue'

const tick = () => new Promise((done) => setTimeout(done, 0))

describe('createOrderedQueue', () => {
  it('entrega resultados na ordem de chegada, mesmo quando um termina antes', async () => {
    const done: string[] = []
    const queue = createOrderedQueue<string, string>({
      run: async (item) => {
        await new Promise((ok) => setTimeout(ok, item === 'a' ? 20 : 0))
        return item.toUpperCase()
      },
      onResult: (_, result) => done.push(result),
      onHalt: () => {},
    })
    queue.push('a')
    queue.push('b')
    queue.push('c')
    await queue.idle()
    expect(done).toEqual(['A', 'B', 'C'])
  })

  it('repete o trecho uma vez; a segunda falha para a fila e espera a decisão', async () => {
    const calls: string[] = []
    let halted: unknown
    const queue = createOrderedQueue<string, string>({
      run: async (item) => {
        calls.push(item)
        // 'a' falha uma vez e passa na repetição; 'b' falha sempre.
        if (item === 'a' && calls.filter((c) => c === 'a').length === 1) throw new Error('motor')
        if (item === 'b') throw new Error('motor')
        return item
      },
      onResult: () => {},
      onHalt: (reason) => (halted = reason),
    })
    queue.push('a')
    queue.push('b')
    queue.push('c')
    await queue.idle()
    expect(calls).toEqual(['a', 'a', 'b', 'b'])
    expect(halted).toBeInstanceOf(Error)
    expect(queue.isHalted()).toBe(true)
    expect(queue.remaining()).toBe(2)
  })

  it('"Try again" retoma o trecho parado e os seguintes', async () => {
    let failing = true
    const done: string[] = []
    const queue = createOrderedQueue<string, string>({
      run: async (item) => {
        if (item === 'a' && failing) throw new Error('motor')
        return item
      },
      onResult: (item) => done.push(item),
      onHalt: () => {},
    })
    queue.push('a')
    queue.push('b')
    await queue.idle()
    expect(done).toEqual([])
    failing = false
    queue.retry()
    await queue.idle()
    expect(done).toEqual(['a', 'b'])
    expect(queue.remaining()).toBe(0)
  })

  it('"Discard" tira o trecho parado e segue com os próximos', async () => {
    const done: string[] = []
    const queue = createOrderedQueue<string, string>({
      run: async (item) => {
        if (item === 'a') throw new Error('motor')
        return item
      },
      onResult: (item) => done.push(item),
      onHalt: () => {},
    })
    queue.push('a')
    queue.push('b')
    await queue.idle()
    queue.discard()
    await queue.idle()
    expect(done).toEqual(['b'])
    await tick()
    expect(queue.remaining()).toBe(0)
  })

  it('"clear" (sessão cancelada) descarta o que falta e não entrega mais nada', async () => {
    const done: string[] = []
    const queue = createOrderedQueue<string, string>({
      run: async (item) => {
        await tick()
        return item
      },
      onResult: (item) => done.push(item),
      onHalt: () => {},
    })
    queue.push('a')
    queue.push('b')
    queue.clear()
    await queue.idle()
    expect(done).toEqual([])
    expect(queue.remaining()).toBe(0)
  })

  it('"halt" (motor não subiu, fila vazia) para e espera "Try again"; o trecho seguinte fica parado até lá', async () => {
    const done: string[] = []
    let halted: unknown
    const queue = createOrderedQueue<string, string>({
      run: async (item) => item,
      onResult: (item) => done.push(item),
      onHalt: (reason) => (halted = reason),
    })
    queue.halt('motor')
    expect(halted).toBe('motor')
    expect(queue.isHalted()).toBe(true)
    queue.push('a')
    await queue.idle()
    expect(done).toEqual([])
    queue.retry()
    await queue.idle()
    expect(done).toEqual(['a'])
  })
})
