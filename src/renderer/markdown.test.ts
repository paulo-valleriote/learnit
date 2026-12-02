import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MarkdownView } from './Markdown'

const render = (text: string) => renderToStaticMarkup(createElement(MarkdownView, { text, onOpen: () => {} }))

// Spec, seção 10: Markdown não confiável nunca executa nem carrega nada.
describe('Markdown não confiável (spec, seção 10)', () => {
  it('renderiza CommonMark com ênfase, listas e código', () => {
    expect(render('**forte** e `código`\n\n- um\n- dois')).toBe(
      '<p><strong>forte</strong> e <code>código</code></p>\n<ul>\n<li>um</li>\n<li>dois</li>\n</ul>',
    )
  })

  it('renderiza tabelas e rodapés', () => {
    const html = render('| a | b |\n|---|---|\n| 1 | 2 |\n\nTexto[^1]\n\n[^1]: nota')
    expect(html).toContain('<table>')
    expect(html).toContain('data-footnotes')
  })

  it('HTML cru vira texto, sem elemento nem atributo', () => {
    const html = render('antes <script>alert(1)</script> <img src=x onerror=alert(1)> <b onclick="x">b</b>')
    expect(html).not.toMatch(/<(script|img|b)\b/)
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toMatch(/<[^>]*onerror/)
  })

  it('imagem vira texto alternativo, sem carregar nada', () => {
    const html = render('![gato *fofo*](http://exemplo.com/gato.png)')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('http://exemplo.com/gato.png')
    expect(html).toContain('gato fofo')
  })

  it('link http(s) mostra o endereço ao lado do texto', () => {
    expect(render('[site](https://exemplo.com/a)')).toBe(
      '<p><a href="https://exemplo.com/a">site</a> (https://exemplo.com/a)</p>',
    )
  })

  it('mostra o endereço normalizado, o mesmo que será aberto', () => {
    expect(render('[site](https://EXEMPLO.com)')).toBe(
      '<p><a href="https://exemplo.com/">site</a> (https://exemplo.com/)</p>',
    )
    expect(render('[x](https://bücher.de/)')).toContain('https://xn--bcher-kva.de/')
  })

  it('link com usuário ou senha vira texto', () => {
    const html = render('[banco](https://usuario:senha@exemplo.com/)')
    expect(html).toBe('<p>banco</p>')
  })

  it('nota de rodapé: referência e volta são âncoras da própria página', () => {
    const html = render('texto[^1]\n\n[^1]: nota')
    expect(html).toContain('href="#user-content-fn-1"')
    expect(html).toContain('href="#user-content-fnref-1"')
    expect(html).not.toMatch(/href="(?!#user-content-)/)
  })

  it('autolink não repete o endereço', () => {
    expect(render('<https://exemplo.com>')).toBe(
      '<p><a href="https://exemplo.com/">https://exemplo.com</a> (https://exemplo.com/)</p>',
    )
  })

  it.each(['[x](javascript:alert(1))', '[x](file:///C:/Windows/win.ini)', '[x](ms-settings:)', '[x](mailto:a@b.c)'])(
    'outro esquema vira só texto: %s',
    (markdown) => {
      const html = render(markdown)
      expect(html).not.toContain('<a')
      expect(html).not.toContain('href')
      expect(html).toContain('<p>x</p>')
    },
  )

  it('recusa Nota acima de 1 MB sem renderizar', () => {
    expect(render('a'.repeat(1024 * 1024 + 1))).toBe(
      '<p role="alert">This note is larger than 1 MB.</p>',
    )
  })

  it('recusa Nota complexa demais sem estourar a pilha nem travar', () => {
    expect(render('>'.repeat(20000) + ' x')).toBe('<p role="alert">This note is too complex to show.</p>')
    expect(render('[a]('.repeat(20000))).toBe('<p role="alert">This note is too complex to show.</p>')
  })
})
