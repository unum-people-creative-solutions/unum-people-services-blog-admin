import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import PublicarNasRedes from './PublicarNasRedes'
import { redesApi, type RedesDoPost, type ResultadoDePublicarNasRedes } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'
import { comoMock } from '@/test/mocks'

// spec: blog-publicar-nas-redes; plano blog-redes S2 AC 3 a 11 e 14.

vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...real, redesApi: { doPost: vi.fn(), publicar: vi.fn() } }
})

const AVISO_DA_LEGENDA = 'Escreva uma legenda de até 2.000 caracteres.'
const AVISO_DA_CAPA = 'O Instagram precisa de uma imagem de capa. Envie a capa de novo.'

const DUAS_REDES: RedesDoPost = {
  facebook: { conectado: true, publicado_em: null },
  instagram: { conectado: true, publicado_em: null, capa_pronta: true },
  legendas: { facebook: 'Legenda sugerida do Facebook', instagram: 'Legenda sugerida do Instagram' },
}
const SO_FACEBOOK: RedesDoPost = {
  ...DUAS_REDES,
  instagram: { conectado: false, publicado_em: null, capa_pronta: false },
}

const fechar = vi.fn()

function renderJanela(postId = 'post-1') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const tela = render(
    <QueryClientProvider client={client}>
      <PublicarNasRedes postId={postId} aoFechar={fechar} />
    </QueryClientProvider>,
  )
  return { client, ...tela }
}

async function aberta(redes: RedesDoPost = DUAS_REDES) {
  comoMock(redesApi.doPost).mockResolvedValue(redes)
  const tela = renderJanela()
  await screen.findByRole('checkbox', { name: 'Facebook' })
  return tela
}

const legendaDo = (rede: 'Facebook' | 'Instagram') => screen.getByRole('textbox', { name: `Legenda do ${rede}` })

function chamada() {
  return comoMock(redesApi.publicar).mock.calls[0] as unknown as [string, { chave: string; facebook: unknown; instagram: unknown }]
}

function resultado(r: Partial<ResultadoDePublicarNasRedes>): ResultadoDePublicarNasRedes {
  return { facebook: null, instagram: null, ...r }
}

describe('Janela Publicar nas redes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    comoMock(redesApi.publicar).mockResolvedValue(resultado({ facebook: { ok: true, url: 'https://www.facebook.com/1_2' } }))
  })

  it('lê as redes do post e mostra o Facebook desmarcado com a legenda sugerida', async () => {
    await aberta()
    expect(redesApi.doPost).toHaveBeenCalledWith('post-1')
    expect(screen.getByRole('dialog', { name: 'Publicar nas redes' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Facebook' })).not.toBeChecked()
    expect(legendaDo('Facebook')).toHaveValue('Legenda sugerida do Facebook')
  })

  it('mostra o Instagram desmarcado com a legenda sugerida quando está conectado', async () => {
    await aberta()
    expect(screen.getByRole('checkbox', { name: 'Instagram' })).not.toBeChecked()
    expect(legendaDo('Instagram')).toHaveValue('Legenda sugerida do Instagram')
  })

  it('não mostra o Instagram quando não está conectado', async () => {
    await aberta(SO_FACEBOOK)
    expect(screen.queryByRole('checkbox', { name: 'Instagram' })).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Legenda do Instagram' })).not.toBeInTheDocument()
  })

  it('a legenda sugerida é editável', async () => {
    const user = userEvent.setup()
    await aberta()
    await user.clear(legendaDo('Facebook'))
    await user.type(legendaDo('Facebook'), 'Minha legenda')
    expect(legendaDo('Facebook')).toHaveValue('Minha legenda')
  })

  it('Facebook com publicado_em diz Já publicado em 09/12/2026.', async () => {
    await aberta({ ...DUAS_REDES, facebook: { conectado: true, publicado_em: '2026-12-09T12:00:00Z' } })
    expect(screen.getByText('Já publicado em 09/12/2026.')).toBeInTheDocument()
  })

  it('Instagram com publicado_em diz Já publicado em 09/12/2026.', async () => {
    await aberta({ ...DUAS_REDES, instagram: { conectado: true, publicado_em: '2026-12-09T12:00:00Z', capa_pronta: true } })
    expect(screen.getByText('Já publicado em 09/12/2026.')).toBeInTheDocument()
  })

  it('capa_pronta false desliga o Instagram com o aviso da capa', async () => {
    await aberta({ ...DUAS_REDES, instagram: { conectado: true, publicado_em: null, capa_pronta: false } })
    expect(screen.getByRole('checkbox', { name: 'Instagram' })).toBeDisabled()
    expect(screen.getByText(AVISO_DA_CAPA)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Facebook' })).toBeEnabled()
  })

  it('legenda vazia de rede marcada mostra o aviso e não envia', async () => {
    const user = userEvent.setup()
    await aberta()
    await user.click(screen.getByRole('checkbox', { name: 'Facebook' }))
    await user.clear(legendaDo('Facebook'))
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))

    expect(screen.getByText(AVISO_DA_LEGENDA)).toBeInTheDocument()
    expect(redesApi.publicar).not.toHaveBeenCalled()
  })

  it('legenda de 2.001 caracteres de rede marcada mostra o aviso e não envia', async () => {
    const user = userEvent.setup()
    await aberta()
    await user.click(screen.getByRole('checkbox', { name: 'Facebook' }))
    // Colar de uma vez: digitar 2.001 caracteres demora.
    await user.clear(legendaDo('Facebook'))
    await user.click(legendaDo('Facebook'))
    await user.paste('a'.repeat(2001))
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))

    expect(screen.getByText(AVISO_DA_LEGENDA)).toBeInTheDocument()
    expect(redesApi.publicar).not.toHaveBeenCalled()
  })

  it('legenda de 2.000 caracteres com emoji e quebra de linha no fim é enviada sem aviso', async () => {
    const user = userEvent.setup()
    await aberta()
    await user.click(screen.getByRole('checkbox', { name: 'Facebook' }))
    const legenda = 'a'.repeat(1990) + '😀'.repeat(10) + '\n'
    await user.clear(legendaDo('Facebook'))
    await user.click(legendaDo('Facebook'))
    await user.paste(legenda)
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))

    await waitFor(() => expect(redesApi.publicar).toHaveBeenCalledTimes(1))
    expect(chamada()[1].facebook).toEqual({ legenda })
    expect(screen.queryByText(AVISO_DA_LEGENDA)).not.toBeInTheDocument()
  })

  it('legenda inválida de rede desmarcada não bloqueia o envio', async () => {
    const user = userEvent.setup()
    await aberta()
    await user.clear(legendaDo('Instagram'))
    await user.click(screen.getByRole('checkbox', { name: 'Facebook' }))
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))

    await waitFor(() => expect(redesApi.publicar).toHaveBeenCalledTimes(1))
    expect(screen.queryByText(AVISO_DA_LEGENDA)).not.toBeInTheDocument()
  })

  it('envia uma vez com a chave e a legenda só do Facebook marcado', async () => {
    const user = userEvent.setup()
    await aberta()
    await user.click(screen.getByRole('checkbox', { name: 'Facebook' }))
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))

    await waitFor(() => expect(redesApi.publicar).toHaveBeenCalledTimes(1))
    const [id, pedido] = chamada()
    expect(id).toBe('post-1')
    expect(pedido.chave).toEqual(expect.any(String))
    expect(pedido.chave.length).toBeGreaterThan(0)
    expect(pedido.facebook).toEqual({ legenda: 'Legenda sugerida do Facebook' })
    expect(pedido.instagram).toBeNull()
  })

  it('envia as legendas editadas das duas redes marcadas', async () => {
    const user = userEvent.setup()
    await aberta()
    await user.click(screen.getByRole('checkbox', { name: 'Facebook' }))
    await user.click(screen.getByRole('checkbox', { name: 'Instagram' }))
    await user.clear(legendaDo('Facebook'))
    await user.type(legendaDo('Facebook'), 'Texto do Face')
    await user.clear(legendaDo('Instagram'))
    await user.type(legendaDo('Instagram'), 'Texto do Insta')
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))

    await waitFor(() => expect(redesApi.publicar).toHaveBeenCalledTimes(1))
    const [, pedido] = chamada()
    expect(pedido.facebook).toEqual({ legenda: 'Texto do Face' })
    expect(pedido.instagram).toEqual({ legenda: 'Texto do Insta' })
  })

  it('enquanto espera a resposta o botão fica desligado com Publicando…', async () => {
    const user = userEvent.setup()
    let responder: (r: ResultadoDePublicarNasRedes) => void = () => {}
    comoMock(redesApi.publicar).mockReturnValue(new Promise<ResultadoDePublicarNasRedes>((resolve) => { responder = resolve }))
    await aberta()
    await user.click(screen.getByRole('checkbox', { name: 'Facebook' }))
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))

    const botao = await screen.findByRole('button', { name: 'Publicando…' })
    expect(botao).toBeDisabled()
    await user.click(botao)
    expect(redesApi.publicar).toHaveBeenCalledTimes(1)

    await act(async () => responder(resultado({ facebook: { ok: true, url: 'https://www.facebook.com/1_2' } })))
    expect(await screen.findByText('Publicado no Facebook')).toBeInTheDocument()
  })

  it('a chave é a mesma em dois envios da mesma janela', async () => {
    const user = userEvent.setup()
    comoMock(redesApi.publicar).mockRejectedValue(new Error('falhou'))
    await aberta()
    await user.click(screen.getByRole('checkbox', { name: 'Facebook' }))
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))
    await screen.findByText('falhou')
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))

    await waitFor(() => expect(redesApi.publicar).toHaveBeenCalledTimes(2))
    const [primeira, segunda] = comoMock(redesApi.publicar).mock.calls as unknown as Array<[string, { chave: string }]>
    expect(segunda[1].chave).toBe(primeira[1].chave)
  })

  it('abrir a janela de novo gera outra chave', async () => {
    const user = userEvent.setup()
    comoMock(redesApi.doPost).mockResolvedValue(DUAS_REDES)
    const primeira = renderJanela()
    await screen.findByRole('checkbox', { name: 'Facebook' })
    await user.click(screen.getByRole('checkbox', { name: 'Facebook' }))
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))
    await waitFor(() => expect(redesApi.publicar).toHaveBeenCalledTimes(1))
    primeira.unmount()

    renderJanela()
    await screen.findByRole('checkbox', { name: 'Facebook' })
    await user.click(screen.getByRole('checkbox', { name: 'Facebook' }))
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))
    await waitFor(() => expect(redesApi.publicar).toHaveBeenCalledTimes(2))

    const [a, b] = comoMock(redesApi.publicar).mock.calls as unknown as Array<[string, { chave: string }]>
    expect(b[1].chave).not.toBe(a[1].chave)
  })

  it('sem rede marcada não envia', async () => {
    const user = userEvent.setup()
    await aberta()
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))
    expect(redesApi.publicar).not.toHaveBeenCalled()
  })

  it('Facebook ok mostra Publicado no Facebook com o link Ver o post', async () => {
    const user = userEvent.setup()
    await aberta()
    await user.click(screen.getByRole('checkbox', { name: 'Facebook' }))
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))

    expect(await screen.findByText('Publicado no Facebook')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver o post' })).toHaveAttribute('href', 'https://www.facebook.com/1_2')
  })

  it('Instagram ok mostra Publicado no Instagram', async () => {
    const user = userEvent.setup()
    comoMock(redesApi.publicar).mockResolvedValue(resultado({ instagram: { ok: true } }))
    await aberta()
    await user.click(screen.getByRole('checkbox', { name: 'Instagram' }))
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))

    expect(await screen.findByText('Publicado no Instagram')).toBeInTheDocument()
  })

  async function publicaInstagramComErro(erro: string) {
    const user = userEvent.setup()
    comoMock(redesApi.publicar).mockResolvedValue(resultado({ instagram: { ok: false, erro } }))
    await aberta()
    await user.click(screen.getByRole('checkbox', { name: 'Instagram' }))
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))
  }

  it('instagram_processando mostra o aviso de processamento', async () => {
    await publicaInstagramComErro('instagram_processando')
    expect(await screen.findByText('O Instagram ainda está processando. Confira o perfil em alguns minutos.')).toBeInTheDocument()
  })

  it('conexao_caida mostra o aviso de conexão caída', async () => {
    await publicaInstagramComErro('conexao_caida')
    expect(await screen.findByText('A conexão com o Facebook caiu. Conecte de novo nas configurações.')).toBeInTheDocument()
  })

  it('capa_sem_jpeg mostra o aviso da capa', async () => {
    await publicaInstagramComErro('capa_sem_jpeg')
    expect(await screen.findByText(AVISO_DA_CAPA)).toBeInTheDocument()
  })

  it('facebook_sem_confirmacao mostra o aviso de que o Facebook não confirmou', async () => {
    await publicaInstagramComErro('facebook_sem_confirmacao')
    expect(
      await screen.findByText('O Facebook não confirmou a publicação a tempo. Confira a Página antes de publicar de novo, para não duplicar o post.'),
    ).toBeInTheDocument()
  })

  it('meta_sem_resposta mostra o aviso de que a rede não respondeu', async () => {
    await publicaInstagramComErro('meta_sem_resposta')
    expect(
      await screen.findByText('A rede não respondeu a tempo. Confira a Página e o perfil antes de publicar de novo, para não duplicar o post.'),
    ).toBeInTheDocument()
  })

  it('falha_na_meta mostra o aviso de que a rede não aceitou a publicação', async () => {
    await publicaInstagramComErro('falha_na_meta')
    expect(await screen.findByText('A rede não aceitou a publicação. Tente de novo em alguns minutos.')).toBeInTheDocument()
    expect(screen.queryByText(/falha_na_meta/)).not.toBeInTheDocument()
  })

  it('post_sem_endereco mostra o aviso de que o blog não está no ar', async () => {
    await publicaInstagramComErro('post_sem_endereco')
    expect(await screen.findByText('O blog ainda não está no ar, então o post não tem endereço para o link.')).toBeInTheDocument()
  })

  it('instagram_error mostra o aviso da imagem da capa', async () => {
    await publicaInstagramComErro('instagram_error')
    expect(await screen.findByText('O Instagram não aceitou a imagem da capa. Troque a capa e tente de novo.')).toBeInTheDocument()
  })

  it('instagram_expired mostra o aviso da imagem da capa', async () => {
    await publicaInstagramComErro('instagram_expired')
    expect(await screen.findByText('O Instagram não aceitou a imagem da capa. Troque a capa e tente de novo.')).toBeInTheDocument()
  })

  it('outro erro mostra A rede recusou com o erro', async () => {
    await publicaInstagramComErro('Invalid image ratio')
    expect(await screen.findByText('A rede recusou: Invalid image ratio')).toBeInTheDocument()
  })

  it('Facebook ok e Instagram com erro aparecem cada um com o seu resultado', async () => {
    const user = userEvent.setup()
    comoMock(redesApi.publicar).mockResolvedValue(
      resultado({ facebook: { ok: true, url: 'https://www.facebook.com/1_2' }, instagram: { ok: false, erro: 'instagram_processando' } }),
    )
    await aberta()
    await user.click(screen.getByRole('checkbox', { name: 'Facebook' }))
    await user.click(screen.getByRole('checkbox', { name: 'Instagram' }))
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))

    expect(await screen.findByText('Publicado no Facebook')).toBeInTheDocument()
    expect(screen.getByText('O Instagram ainda está processando. Confira o perfil em alguns minutos.')).toBeInTheDocument()
    expect(screen.queryByText('Publicado no Instagram')).not.toBeInTheDocument()
  })

  it('Agora não sem rede marcada não envia nada e fecha', async () => {
    const user = userEvent.setup()
    await aberta()
    await user.click(screen.getByRole('button', { name: 'Agora não' }))

    expect(redesApi.publicar).not.toHaveBeenCalled()
    expect(fechar).toHaveBeenCalledTimes(1)
  })

  it('fechar sem rede marcada não envia nada e fecha', async () => {
    const user = userEvent.setup()
    await aberta()
    await user.click(screen.getByRole('button', { name: 'Fechar janela' }))

    expect(redesApi.publicar).not.toHaveBeenCalled()
    expect(fechar).toHaveBeenCalledTimes(1)
  })

  it.each([
    [400, 'legenda_invalida'],
    [403, 'Você não tem permissão para fazer isso nesta empresa.'],
    [409, 'post_nao_publicado'],
  ])('POST %i mostra a mensagem do erro e mantém a legenda editada', async (status, mensagem) => {
    const user = userEvent.setup()
    const erro = Object.assign(new Error(mensagem), status === 403 ? { status, permissao: 'blog.post.publicar' } : { status })
    comoMock(redesApi.publicar).mockRejectedValue(erro)
    await aberta()
    await user.click(screen.getByRole('checkbox', { name: 'Facebook' }))
    await user.clear(legendaDo('Facebook'))
    await user.type(legendaDo('Facebook'), 'Legenda editada')
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))

    const alerta = await screen.findByRole('alert')
    expect(within(alerta).getByText(mensagem)).toBeInTheDocument()
    expect(legendaDo('Facebook')).toHaveValue('Legenda editada')
    expect(screen.getByRole('checkbox', { name: 'Facebook' })).toBeChecked()
  })

  it('POST com falha de rede mostra a mensagem do erro e mantém a legenda editada', async () => {
    const user = userEvent.setup()
    comoMock(redesApi.publicar).mockRejectedValue(new TypeError('Failed to fetch'))
    await aberta()
    await user.click(screen.getByRole('checkbox', { name: 'Facebook' }))
    await user.clear(legendaDo('Facebook'))
    await user.type(legendaDo('Facebook'), 'Legenda editada')
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))

    const alerta = await screen.findByRole('alert')
    expect(within(alerta).getByText('Failed to fetch')).toBeInTheDocument()
    expect(legendaDo('Facebook')).toHaveValue('Legenda editada')
  })
})
