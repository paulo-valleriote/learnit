import { describe, expect, it } from 'vitest'
import { dbfs, FLOOR_DB } from './level'

describe('nível em dBFS', () => {
  it('converte a amplitude e limita à escala', () => {
    expect(dbfs(1)).toBe(0)
    expect(dbfs(0.1)).toBeCloseTo(-20)
    expect(dbfs(0)).toBe(FLOOR_DB)
    expect(dbfs(2)).toBe(0)
  })
})
