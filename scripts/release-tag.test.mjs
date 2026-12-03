import { describe, expect, it } from 'vitest'
import { releaseFor } from './release-tag.mjs'

describe('releaseFor', () => {
  it('aceita a tag igual ao package.json e marca 0.x como pre-release', () => {
    expect(releaseFor('v0.1.0', '0.1.0')).toEqual({ version: '0.1.0', prerelease: true })
  })

  it('a partir de 1.0.0 não é pre-release', () => {
    expect(releaseFor('v1.0.0', '1.0.0')).toEqual({ version: '1.0.0', prerelease: false })
  })

  it('pre-release do SemVer conta como pre-release', () => {
    expect(releaseFor('v1.2.0-rc.1', '1.2.0-rc.1')).toEqual({ version: '1.2.0-rc.1', prerelease: true })
  })

  it('falha se a tag não bater com o package.json', () => {
    expect(() => releaseFor('v0.1.1', '0.1.0')).toThrow(/não bate/)
  })

  it('falha sem o v inicial ou com formato que não é SemVer', () => {
    expect(() => releaseFor('0.1.0', '0.1.0')).toThrow(/SemVer/)
    expect(() => releaseFor('v0.1', '0.1')).toThrow(/SemVer/)
    expect(() => releaseFor('v01.1.0', '01.1.0')).toThrow(/SemVer/)
  })

  it('versão abaixo de 0.1.0 não sai', () => {
    expect(() => releaseFor('v0.0.9', '0.0.9')).toThrow(/0\.1\.0/)
  })
})
