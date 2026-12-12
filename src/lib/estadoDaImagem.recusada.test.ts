import { describe, expect, it } from 'vitest'
import { fraseDoMotivo } from './estadoDaImagem'

// imagem-recusada-com-aviso S1 AC 3: a frase de cada motivo que a API grava.

describe('frase do motivo', () => {
  it('devolve a frase exata dos 5 motivos', () => {
    expect(fraseDoMotivo('type')).toBe('o arquivo não é uma imagem JPEG, PNG ou WebP. Envie outra.')
    expect(fraseDoMotivo('size')).toBe('o arquivo passa de 10 MB. Envie outra.')
    expect(fraseDoMotivo('pixels')).toBe('a imagem passa de 25 megapixels. Envie outra.')
    expect(fraseDoMotivo('decode')).toBe('o arquivo está corrompido ou não pôde ser lido. Envie outra.')
    expect(fraseDoMotivo('falha')).toBe('houve uma falha no processamento. Envie a imagem de novo.')
  })

  it('motivo fora dos 5 ou ausente usa a frase de falha', () => {
    const falha = 'houve uma falha no processamento. Envie a imagem de novo.'
    expect(fraseDoMotivo('xyz')).toBe(falha)
    expect(fraseDoMotivo(undefined)).toBe(falha)
    expect(fraseDoMotivo('xyz')).not.toContain('undefined')
    expect(fraseDoMotivo(undefined)).not.toContain('undefined')
  })
})
