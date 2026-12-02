import { describe, expect, it } from 'vitest'
import { isWebLink } from './links'

describe('link que abre no navegador (spec, seção 10)', () => {
  it.each(['https://example.com/a?b=1', 'http://127.0.0.1:8080/', 'HTTPS://EXAMPLE.COM'])('aceita %s', (url) => {
    expect(isWebLink(url)).toBe(true)
  })

  it.each([
    'javascript:alert(1)',
    'file:///C:/Windows/win.ini',
    'mailto:a@b.c',
    'app://learnit/index.html',
    'ms-settings:',
    'data:text/html,hi',
    '\\\\server\\share',
    '#fragmento',
    '/caminho/relativo',
    '',
    undefined,
    'https://usuario:senha@exemplo.com/',
    'https://usuario@exemplo.com/',
  ])('recusa %s', (url) => {
    expect(isWebLink(url)).toBe(false)
  })
})
