import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { UpLoader } from './UpLoader'

const CSS = readFileSync(path.resolve(__dirname, 'UpLoader.css'), 'utf8')
const WEBP = path.resolve(__dirname, '../../public/logo-up-loader.webp')

/** O CSS sem espaços a mais, para comparar valores sem depender da formatação. */
function achatar(texto: string) {
  return texto.replace(/\s+/g, ' ').trim()
}

/** O corpo `{ ... }` que começa na primeira ocorrência de `abertura`, com as chaves casadas. */
function bloco(css: string, abertura: string): string {
  const inicio = css.indexOf(abertura)
  if (inicio < 0) throw new Error(`não achei "${abertura}" no CSS`)
  const abre = css.indexOf('{', inicio)
  let fundo = 1
  let i = abre + 1
  while (fundo > 0 && i < css.length) {
    if (css[i] === '{') fundo++
    else if (css[i] === '}') fundo--
    i++
  }
  return css.slice(abre + 1, i - 1)
}

/** Os quadros de um `@keyframes`: { '0%': 'stroke-dashoffset: 1', ... }; `0%, 48%` vira dois quadros. */
function quadros(nome: string): Record<string, string> {
  const corpo = bloco(CSS, `@keyframes ${nome}`)
  const saida: Record<string, string> = {}
  for (const m of corpo.matchAll(/([\d.%,\s]+)\{([^}]*)\}/g)) {
    for (const ponto of m[1].split(',')) saida[ponto.trim()] = achatar(m[2]).replace(/;$/, '')
  }
  return saida
}

function renderizar(props: { tamanho: number; rotulo?: string } = { tamanho: 18 }) {
  const { container } = render(<UpLoader {...props} />)
  const svg = container.querySelector('svg')
  if (!svg) throw new Error('o UpLoader não desenhou um svg')
  return svg
}

function porPrefixo(svg: Element, prefixo: string): Element {
  const el = svg.querySelector(`[id^="${prefixo}"]`)
  if (!el) throw new Error(`sem elemento com id começando em ${prefixo}`)
  return el
}

describe('UpLoader', () => {
  it('desenha o svg 0 0 461 541 na largura de tamanho e com altura proporcional', () => {
    const svg = renderizar({ tamanho: 18 })
    expect(svg.getAttribute('viewBox')).toBe('0 0 461 541')
    expect(svg.getAttribute('width')).toBe('18')
    expect(svg).toHaveClass('up-loader')
    const regra = achatar(bloco(CSS, '.up-loader {'))
    expect(regra).toContain('aspect-ratio: 461 / 541')
    expect(regra).toContain('height: auto')

    const maior = render(<UpLoader tamanho={84} />).container.querySelector('svg')
    expect(maior?.getAttribute('width')).toBe('84')
  })

  it('a logo de fundo do loader tem opacidade .2 e mantém o filtro de cinza', () => {
    const regra = achatar(bloco(CSS, '.up-loader .up-ghost'))
    expect(regra).toMatch(/(^|[\s;{])opacity: \.2;/)
    expect(regra).toContain('filter: grayscale(1)')
  })

  it('serve a imagem da logo de public/logo-up-loader.webp', () => {
    const svg = renderizar()
    const imagens = [...svg.querySelectorAll('image')]
    // a fantasma, a revelada pela máscara da fita e a da máscara do reflexo
    expect(imagens).toHaveLength(3)
    for (const img of imagens) expect(img.getAttribute('href')).toBe('/logo-up-loader.webp')
    const fantasma = svg.querySelector('image.up-ghost')
    expect(fantasma).not.toBeNull()

    // o arquivo em public/: webp de 256 x 300 px e 11,7 KB
    const bytes = readFileSync(WEBP)
    expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF')
    expect(bytes.subarray(8, 12).toString('ascii')).toBe('WEBP')
    const tipo = bytes.subarray(12, 16).toString('ascii')
    let largura: number
    let altura: number
    if (tipo === 'VP8X') {
      largura = 1 + bytes.readUIntLE(24, 3)
      altura = 1 + bytes.readUIntLE(27, 3)
    } else if (tipo === 'VP8L') {
      const bits = bytes.readUInt32LE(21)
      largura = 1 + (bits & 0x3fff)
      altura = 1 + ((bits >> 14) & 0x3fff)
    } else {
      largura = bytes.readUInt16LE(26) & 0x3fff
      altura = bytes.readUInt16LE(28) & 0x3fff
    }
    expect([largura, altura]).toEqual([256, 300])
    expect(statSync(WEBP).size).toBe(11720)
  })

  it('com rotulo tem role img e aria-label igual ao rotulo', () => {
    const svg = renderizar({ tamanho: 56, rotulo: 'Carregando' })
    expect(svg.getAttribute('role')).toBe('img')
    expect(svg.getAttribute('aria-label')).toBe('Carregando')
    expect(svg.hasAttribute('aria-hidden')).toBe(false)
  })

  it('sem rotulo fica aria-hidden', () => {
    const svg = renderizar({ tamanho: 18 })
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.hasAttribute('role')).toBe(false)
    expect(svg.hasAttribute('aria-label')).toBe(false)
  })

  it('a fita se desenha de 0 a 50 por cento e se apaga de 62 a 100 no mesmo sentido', () => {
    const regra = achatar(bloco(CSS, '.up-loader .up-fita {'))
    expect(regra).toContain('stroke-dasharray: 1 2')
    expect(regra).toContain('animation: up-fita 3.6s infinite cubic-bezier(.65, 0, .35, 1)')
    expect(quadros('up-fita')).toEqual({
      '0%': 'stroke-dashoffset: 1',
      '50%': 'stroke-dashoffset: 0',
      '62%': 'stroke-dashoffset: 0',
      '100%': 'stroke-dashoffset: -1',
    })
    // os quatro traços da máscara usam essa animação
    const svg = renderizar()
    expect(svg.querySelectorAll('mask path.up-fita')).toHaveLength(4)
  })

  it('o reflexo passa de 48 a 64 por cento', () => {
    const regra = achatar(bloco(CSS, '.up-loader .up-sheen {'))
    expect(regra).toContain('animation: up-sheen 3.6s infinite cubic-bezier(.4, 0, .2, 1)')
    expect(quadros('up-sheen')).toEqual({
      '0%': 'transform: translateX(-520px)',
      '48%': 'transform: translateX(-520px)',
      '64%': 'transform: translateX(560px)',
      '100%': 'transform: translateX(560px)',
    })
    const svg = renderizar()
    expect(svg.querySelector('rect.up-sheen')).not.toBeNull()
  })

  it('os quatro traços seguem um caminho só com a dobra em arco em torno de 183 405', () => {
    const svg = renderizar()
    const tracos = [...porPrefixo(svg, 'up-m').querySelectorAll('path')]
    expect(tracos).toHaveLength(4)
    expect(tracos.map((p) => p.getAttribute('pathLength'))).toEqual(['0.2924', '0.8161', '0.8161', '1'])
    expect(tracos.map((p) => p.getAttribute('stroke-width'))).toEqual(['132', '300', '104', '104'])

    const [u, dobra, p, diagonal] = tracos.map((t) => t.getAttribute('d') ?? '')
    // o braço do U e a base, até o fim da base
    expect(u).toBe('M61 80 L61 400 L154.5 454.4')
    // os outros três continuam o mesmo caminho: base, arco, coluna do P e diagonal
    expect(dobra.startsWith(`${u} `)).toBe(true)
    expect(p).toBe(dobra)
    expect(dobra).toContain('L183 458') // o arco passa por baixo do canto de dentro
    expect(dobra).toContain('L224 405 L224 46') // e sobe pela coluna do P
    expect(dobra).toContain('L426 160 L426 232') // até o fim do P
    expect(diagonal.startsWith(`${dobra} `)).toBe(true)

    // os pontos do arco contornam o canto de dentro (183, 405) sem cortá-lo: ficam num anel em torno dele
    const pontos = [...dobra.matchAll(/L([\d.]+) ([\d.]+)/g)]
      .map((m) => [Number(m[1]), Number(m[2])])
      .slice(2, 22) // do L160.1 456.3 ao L224 405
    expect(pontos.length).toBeGreaterThan(15)
    for (const [x, y] of pontos) {
      const raio = Math.hypot(x - 183, y - 405)
      expect(raio).toBeGreaterThan(40)
      expect(raio).toBeLessThan(60)
    }
  })

  it('os recortes do U, da dobra e do P são os da referência', () => {
    const svg = renderizar()
    const u = porPrefixo(svg, 'up-ku').querySelector('polygon')
    expect(u?.getAttribute('points')).toBe('-200,-200 183,-200 183,405 32,664 -200,900')
    const dobra = porPrefixo(svg, 'up-kc').querySelector('polygon')
    expect(dobra?.getAttribute('points')).toBe('182,404 483,404 483,705 31,705 31,663')
    const p = porPrefixo(svg, 'up-kp').querySelector('rect')
    expect(['x', 'y', 'width', 'height'].map((a) => p?.getAttribute(a))).toEqual(['183', '-200', '500', '605'])
  })

  it('a diagonal do P só aparece a partir de x 264', () => {
    const svg = renderizar()
    const r = porPrefixo(svg, 'up-kd').querySelector('rect')
    expect(['x', 'y', 'width', 'height'].map((a) => r?.getAttribute(a))).toEqual(['264', '-100', '400', '800'])
    const traco = [...porPrefixo(svg, 'up-m').querySelectorAll('path')][3]
    expect(traco.getAttribute('d')?.endsWith(' L203 383')).toBe(true)
  })

  it('dois UpLoader na mesma tela não repetem id', () => {
    const { container } = render(
      <>
        <UpLoader tamanho={18} />
        <UpLoader tamanho={56} rotulo="Carregando" />
      </>,
    )
    const [a, b] = [...container.querySelectorAll('svg')]
    const ids = [...container.querySelectorAll('[id]')].map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)

    for (const svg of [a, b]) {
      const meus = [...svg.querySelectorAll('[id]')].map((e) => e.id)
      // os sete ids, cada um com sufixo
      expect(meus).toHaveLength(7)
      for (const prefixo of ['up-m', 'up-ku', 'up-kc', 'up-kp', 'up-kd', 'up-g', 'up-a']) {
        const achados = meus.filter((id) => id.startsWith(prefixo) && id.length > prefixo.length)
        expect(achados.length).toBeGreaterThan(0)
      }
      // cada referência a um id aponta para um id da mesma instância
      const referencias = [...svg.querySelectorAll('[mask], [clip-path], [fill]')].flatMap((e) =>
        ['mask', 'clip-path', 'fill']
          .map((attr) => e.getAttribute(attr))
          .filter((v): v is string => !!v && v.startsWith('url('))
          .map((v) => v.slice(5, -1)),
      )
      expect(referencias.length).toBeGreaterThanOrEqual(7)
      for (const ref of referencias) expect(meus).toContain(ref)
    }
    const dosA = new Set([...a.querySelectorAll('[id]')].map((e) => e.id))
    for (const e of b.querySelectorAll('[id]')) expect(dosA.has(e.id)).toBe(false)
  })

  it('com menos movimento mostra a logo inteira e pulsa de 0.55 a 1 em 1.6 s', () => {
    const mq = bloco(CSS, '@media (prefers-reduced-motion: reduce)')
    expect(achatar(bloco(mq, '.up-loader .up-fita'))).toContain('animation: none')
    expect(achatar(bloco(mq, '.up-loader .up-fita'))).toContain('stroke-dashoffset: 0')
    expect(achatar(bloco(mq, '.up-loader .up-sheen'))).toContain('animation: none')
    expect(achatar(bloco(mq, '.up-loader {'))).toContain('animation: up-pulso 1.6s infinite ease-in-out')
    expect(quadros('up-pulso')).toEqual({
      '0%': 'opacity: .55',
      '100%': 'opacity: .55',
      '50%': 'opacity: 1',
    })
  })
})
