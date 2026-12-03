import { describe, expect, it } from 'vitest'
import { checkSvg, SVG_LIMITS } from './svg-safe'

const NS = 'xmlns="http://www.w3.org/2000/svg"'
const svg = (body: string, root = `<svg ${NS} viewBox="0 0 1280 720">`) => `${root}${body}</svg>`
const ok = (source: string) => {
  const result = checkSvg(source)
  if (!result.ok) throw new Error(`esperava aceitar: ${result.reason}`)
  return result.svg
}
const reason = (source: string) => {
  const result = checkSvg(source)
  if (result.ok) throw new Error('esperava recusar')
  return result.reason
}

describe('SVG: lista de permissões (spec, seção 10)', () => {
  it('aceita um slide simples e devolve o SVG reescrito, só com o permitido', () => {
    const out = ok(svg('<rect width="1280" height="720" fill="#f3f6fc"/><text x="64" y="110" font-size="48">Oi &amp; tchau</text>'))
    expect(out.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">')).toBe(true)
    expect(out).toContain('Oi &amp; tchau')
  })

  it('aceita a cópia interna por fragmento, gradiente e classes num <style>', () => {
    ok(
      svg(
        '<defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient></defs>' +
          '<style>.t{fill:#1b2541;font-size:32px}.a,.b{stroke:#2a44bc}</style>' +
          '<rect class="t" fill="url(#g)" style="opacity:0.5"/><path d="M0 0L10 10"/>',
      ),
    )
  })

  it.each([
    ['script', '<script>alert(1)</script>'],
    ['foreignObject', '<foreignObject><div/></foreignObject>'],
    ['image', '<image href="x.png"/>'],
    ['use externo', '<use href="https://exemplo.invalid/a.svg#x"/>'],
    ['a', '<a href="#x"><rect/></a>'],
    ['animate', '<animate attributeName="x"/>'],
    ['set', '<set attributeName="x"/>'],
    ['filter', '<filter id="f"/>'],
    ['desc', '<desc>nada</desc>'],
  ])('recusa o elemento %s', (_, body) => {
    expect(reason(svg(body))).toMatch(/elemento/)
  })

  it.each([
    ['onload', '<rect onload="alert(1)"/>'],
    ['onclick', '<rect onclick="x()"/>'],
    ['href externo', '<rect href="https://exemplo.invalid/"/>'],
    ['xlink:href externo', '<rect xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="https://exemplo.invalid/"/>'],
    ['fill com url externo', '<rect fill="url(https://exemplo.invalid/x.svg#a)"/>'],
    ['style com url externo', '<rect style="fill:url(https://exemplo.invalid/x)"/>'],
    ['style com propriedade fora da lista', '<rect style="behavior:url(#a)"/>'],
    ['style com @import', '<rect style="@import x"/>'],
    ['style com barra invertida', '<rect style="fill:\\75 rl(x)"/>'],
    ['style com comentário', '<rect style="fill:red/*x*/"/>'],
    ['<style> com @import', '<style>@import "https://exemplo.invalid/a.css";</style>'],
    ['<style> com seletor de tag', '<style>rect{fill:red}</style>'],
    ['<style> com url externo', '<style>.a{fill:url(https://exemplo.invalid/)}</style>'],
    ['<style> com seletor de atributo', '<style>[href]{fill:red}</style>'],
  ])('recusa atributo ou CSS perigoso: %s', (_, body) => {
    expect(checkSvg(svg(body)).ok).toBe(false)
  })

  it('recusa entidade e DOCTYPE, inclusive entidade externa', () => {
    expect(checkSvg(`<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///c:/x">]>${svg('<text>&x;</text>')}`).ok).toBe(false)
    expect(checkSvg(svg('<text>&nbsp;</text>')).ok).toBe(false)
    expect(checkSvg(svg('<text>a & b</text>')).ok).toBe(false)
    expect(checkSvg(svg('<text>&#0;</text>')).ok).toBe(false)
  })

  it('recusa instrução de processamento além da declaração XML e CDATA com código', () => {
    expect(checkSvg(`<?xml-stylesheet href="x.css"?>${svg('')}`).ok).toBe(false)
    expect(checkSvg(svg('<style><![CDATA[@import "x";]]></style>')).ok).toBe(false)
  })

  it('aceita a declaração XML e comentários', () => {
    ok(`<?xml version="1.0" encoding="UTF-8"?>\n<!-- comentário -->${svg('<rect/>')}`)
  })

  it('recusa namespace que não é o do SVG, prefixo sem declaração e atributo com prefixo', () => {
    expect(reason(`<svg ${NS} viewBox="0 0 1280 720"><x:script xmlns:x="http://exemplo.invalid/"/></svg>`)).toMatch(/elemento/)
    expect(checkSvg(`<svg ${NS} viewBox="0 0 1280 720"><s:rect/></svg>`).ok).toBe(false)
    expect(checkSvg(`<svg xmlns="http://exemplo.invalid/" viewBox="0 0 1280 720"><rect/></svg>`).ok).toBe(false)
    expect(checkSvg(`<svg viewBox="0 0 1280 720"><rect/></svg>`).ok).toBe(false)
    expect(checkSvg(svg('<rect xmlns:q="http://exemplo.invalid/" q:x="1"/>')).ok).toBe(false)
  })

  it('recusa prefixo de namespace (só xmlns exato) e raiz que não é svg', () => {
    expect(checkSvg(`<s:svg xmlns:s="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><s:rect/></s:svg>`).ok).toBe(false)
    expect(checkSvg(svg('', `<svg ${NS} xmlns:s="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">`)).ok).toBe(false)
    expect(reason(`<html ${NS}/>`)).toMatch(/raiz|elemento/)
  })

  it('recusa caractere de controle e entidade numérica que o XML não aceita', () => {
    expect(checkSvg(svg('<text>a\u0001b</text>')).ok).toBe(false)
    expect(checkSvg(svg('<text>&#1;</text>')).ok).toBe(false)
    expect(checkSvg(svg('<text>&#9;&#10;ok</text>')).ok).toBe(true)
  })

  it('recusa atributo repetido também com espaços entre eles', () => {
    expect(checkSvg(svg('<rect fill="red"   fill="blue"/>')).ok).toBe(false)
  })

  it('CSS hostil de 290 KB é conferido em tempo folgado (sem retrocesso)', () => {
    const value = 'a' + ' '.repeat(200_000) + '!'
    const started = Date.now()
    const result = checkSvg(svg(`<rect style="fill:${value}"/>`))
    expect(Date.now() - started).toBeLessThan(2000)
    expect(result.ok).toBe(true)
    const sheet = checkSvg(svg(`<style>.a{fill:red${' '.repeat(200_000)}}</style>`))
    expect(sheet.ok).toBe(true)
  })

  it('exige viewBox 0 0 1280 720 e um só elemento raiz', () => {
    expect(checkSvg(`<svg ${NS} viewBox="0 0 800 600"/>`).ok).toBe(false)
    expect(checkSvg(`<svg ${NS}/>`).ok).toBe(false)
    expect(checkSvg(`${svg('')}${svg('')}`).ok).toBe(false)
    expect(checkSvg('texto solto').ok).toBe(false)
  })

  it('recusa XML malformado (tags não fechadas, atributo sem aspas, duplicado)', () => {
    expect(checkSvg(`<svg ${NS} viewBox="0 0 1280 720"><rect></svg>`).ok).toBe(false)
    expect(checkSvg(svg('<rect fill=red/>')).ok).toBe(false)
    expect(checkSvg(svg('<rect fill="red" fill="blue"/>')).ok).toBe(false)
    expect(checkSvg(svg('<rect fill="red"')).ok).toBe(false)
  })

  it('recusa tamanho, número de elementos e profundidade acima dos limites', () => {
    const big = svg(`<text>${'x'.repeat(SVG_LIMITS.bytes)}</text>`)
    expect(reason(big)).toMatch(/grande|tamanho/)
    const wide = svg('<rect/>'.repeat(SVG_LIMITS.elements + 1))
    expect(reason(wide)).toMatch(/elementos/)
    const deep = svg('<g>'.repeat(SVG_LIMITS.depth) + '<rect/>' + '</g>'.repeat(SVG_LIMITS.depth))
    expect(reason(deep)).toMatch(/profundidade/)
  })

  it('o SVG devolvido não contém o que foi recusado (saída canônica)', () => {
    const out = ok(svg('<rect width="10" height="10"/><text>a &lt;b&gt;</text>'))
    expect(out).toContain('a &lt;b&gt;')
    expect(checkSvg(svg('<rect data-x="1"/>')).ok).toBe(false)
  })
})
