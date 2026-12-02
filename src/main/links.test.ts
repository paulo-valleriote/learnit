import { describe, expect, it, vi } from 'vitest'
import { openWebLink } from './links'

describe('abrir link pelo processo principal (spec, seção 10)', () => {
  it('abre http(s) no navegador com o endereço normalizado', async () => {
    const open = vi.fn(async () => {})
    expect(await openWebLink('https://Example.com/a', open)).toBe(true)
    expect(open).toHaveBeenCalledWith('https://example.com/a')
  })

  it.each(['javascript:alert(1)', 'file:///C:/x', 'ms-settings:', 'mailto:a@b.c', 'https://u:p@exemplo.com', 42, undefined])(
    'não abre %s',
    async (url) => {
      const open = vi.fn(async () => {})
      expect(await openWebLink(url, open)).toBe(false)
      expect(open).not.toHaveBeenCalled()
    },
  )
})
