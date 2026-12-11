import { describe, expect, it } from 'vitest'
import { AVISO_DA_CAPA, legendaValida, mensagemDoErroDaRede, urlDeAutorizacao } from './redes'

// spec: blog-publicar-nas-redes; plano blog-redes S1 AC 6, door 1.

describe('urlDeAutorizacao', () => {
  it('aponta para o diálogo v27.0 da Meta com client_id, redirect_uri, state e os cinco scopes', () => {
    const url = new URL(urlDeAutorizacao({ appId: '1234567890', origem: 'https://blog-admin.unumpeople.com.br', state: 'abc-state' }))
    expect(`${url.origin}${url.pathname}`).toBe('https://www.facebook.com/v27.0/dialog/oauth')
    expect(url.searchParams.get('client_id')).toBe('1234567890')
    expect(url.searchParams.get('redirect_uri')).toBe('https://blog-admin.unumpeople.com.br/configuracoes/redes/callback')
    expect(url.searchParams.get('state')).toBe('abc-state')
    expect(url.searchParams.get('scope')).toBe(
      'pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish',
    )
  })
})

// plano blog-redes S2 AC 6: a legenda de uma rede marcada tem de 1 a 2.000 caracteres.
describe('legendaValida', () => {
  it('legenda vazia é recusada', () => {
    expect(legendaValida('')).toBe(false)
  })

  it('legenda de 1 caractere é aceita', () => {
    expect(legendaValida('a')).toBe(true)
  })

  it('legenda de 2.000 caracteres é aceita', () => {
    expect(legendaValida('a'.repeat(2000))).toBe(true)
  })

  it('legenda de 2.001 caracteres é recusada', () => {
    expect(legendaValida('a'.repeat(2001))).toBe(false)
  })

  // A API conta caracteres (runas) depois de tirar os espaços das pontas: um emoji é 1 caractere.
  it('legenda de 2.000 caracteres com emoji é aceita', () => {
    expect(legendaValida('a'.repeat(1990) + '😀'.repeat(10))).toBe(true)
    expect(legendaValida('😀'.repeat(1500))).toBe(true)
    expect(legendaValida('😀'.repeat(2000))).toBe(true)
  })

  it('legenda de 2.001 caracteres com emoji é recusada', () => {
    expect(legendaValida('a'.repeat(1991) + '😀'.repeat(10))).toBe(false)
    expect(legendaValida('😀'.repeat(2001))).toBe(false)
  })

  it('espaço e quebra de linha nas pontas não contam: 2.000 caracteres mais eles é aceita', () => {
    expect(legendaValida('a'.repeat(2000) + '\n')).toBe(true)
    expect(legendaValida('  \n' + 'a'.repeat(2000) + ' \r\n\t')).toBe(true)
  })

  it('espaço e quebra de linha nas pontas não escondem 2.001 caracteres', () => {
    expect(legendaValida('a'.repeat(2001) + '\n')).toBe(false)
    expect(legendaValida('\n ' + 'a'.repeat(2001))).toBe(false)
  })

  it('legenda só de espaços e quebras de linha é recusada', () => {
    expect(legendaValida('   \n\t ')).toBe(false)
  })

  it('espaço no meio conta como caractere', () => {
    expect(legendaValida('a' + ' '.repeat(1999) + 'b')).toBe(false)
    expect(legendaValida('a' + ' '.repeat(1998) + 'b')).toBe(true)
  })
})

describe('mensagemDoErroDaRede', () => {
  const CAPA = 'O Instagram não aceitou a imagem da capa. Troque a capa e tente de novo.'

  it('facebook_sem_confirmacao diz que o Facebook não confirmou e manda conferir a Página', () => {
    expect(mensagemDoErroDaRede('facebook_sem_confirmacao')).toBe(
      'O Facebook não confirmou a publicação a tempo. Confira a Página antes de publicar de novo, para não duplicar o post.',
    )
  })

  it('meta_sem_resposta diz que a rede não respondeu e manda conferir a Página e o perfil', () => {
    expect(mensagemDoErroDaRede('meta_sem_resposta')).toBe(
      'A rede não respondeu a tempo. Confira a Página e o perfil antes de publicar de novo, para não duplicar o post.',
    )
  })

  it('falha_na_meta diz que a rede não aceitou a publicação', () => {
    expect(mensagemDoErroDaRede('falha_na_meta')).toBe('A rede não aceitou a publicação. Tente de novo em alguns minutos.')
  })

  it('post_sem_endereco diz que o blog ainda não está no ar', () => {
    expect(mensagemDoErroDaRede('post_sem_endereco')).toBe('O blog ainda não está no ar, então o post não tem endereço para o link.')
  })

  it('instagram_error diz que o Instagram não aceitou a imagem da capa', () => {
    expect(mensagemDoErroDaRede('instagram_error')).toBe(CAPA)
  })

  it('instagram_expired diz a mesma frase da imagem da capa', () => {
    expect(mensagemDoErroDaRede('instagram_expired')).toBe(CAPA)
  })

  it('erro que não é código segue A rede recusou com o erro', () => {
    expect(mensagemDoErroDaRede('Invalid image ratio')).toBe('A rede recusou: Invalid image ratio')
    expect(mensagemDoErroDaRede('texto_que_nao_e_codigo')).toBe('A rede recusou: texto_que_nao_e_codigo')
  })

  it('instagram_processando segue com a frase de hoje', () => {
    expect(mensagemDoErroDaRede('instagram_processando')).toBe('O Instagram ainda está processando. Confira o perfil em alguns minutos.')
  })

  it('conexao_caida segue com a frase de hoje', () => {
    expect(mensagemDoErroDaRede('conexao_caida')).toBe('A conexão com o Facebook caiu. Conecte de novo nas configurações.')
  })

  it('capa_sem_jpeg segue com a frase de hoje', () => {
    expect(mensagemDoErroDaRede('capa_sem_jpeg')).toBe(AVISO_DA_CAPA)
  })
})
