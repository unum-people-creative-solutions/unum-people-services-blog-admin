import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import SecaoRedes from './SecaoRedes'
import { acessosApi, redesApi, type MeusAcessos, type SituacaoDasRedes } from '@/lib/api'
import { navegarPara } from '@/lib/redes'
import { useAuthStore } from '@/store/useAuthStore'
import { comoMock } from '@/test/mocks'

// spec: blog-publicar-nas-redes; plano blog-redes S1 AC 1 a 6, 12 e 13.

vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...real,
    acessosApi: { get: vi.fn() },
    redesApi: { situacao: vi.fn(), desconectar: vi.fn() },
  }
})
vi.mock('@/lib/redes', async () => {
  const real = await vi.importActual<typeof import('@/lib/redes')>('@/lib/redes')
  return { ...real, navegarPara: vi.fn() }
})

function acessos(...permissoes: string[]): MeusAcessos {
  return {
    tenant_id: 'tenant-1',
    operador: false,
    ferramentas: [
      { id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p', nome: 'P', sistema: false, implicito: false }, permissoes },
    ],
  }
}

const GERIR = acessos('blog.post.ver', 'blog.config.gerir')
const SO_VER = acessos('blog.post.ver')

const SEM_CONEXAO: SituacaoDasRedes = {
  disponivel: true,
  motivo: '',
  meta_app_id: 'app-123',
  meta: { conectada: false, caida: false, pagina: '', instagram: '' },
}
const CONECTADA: SituacaoDasRedes = {
  ...SEM_CONEXAO,
  meta: { conectada: true, caida: false, pagina: 'Clínica Vida', instagram: 'clinicavida' },
}
const SEM_INSTAGRAM: SituacaoDasRedes = {
  ...SEM_CONEXAO,
  meta: { conectada: true, caida: false, pagina: 'Clínica Vida', instagram: '' },
}

function renderSecao() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <SecaoRedes />
    </QueryClientProvider>,
  )
}

async function acessosLidos() {
  await waitFor(() => expect(acessosApi.get).toHaveBeenCalled())
  await act(async () => {})
}

function prepara(situacao: SituacaoDasRedes | Error, acesso: MeusAcessos = GERIR) {
  if (situacao instanceof Error) comoMock(redesApi.situacao).mockRejectedValue(situacao)
  else comoMock(redesApi.situacao).mockResolvedValue(situacao)
  comoMock(acessosApi.get).mockResolvedValue(acesso)
}

describe('Seção Redes sociais', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.sessionStorage.clear()
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
  })

  it('sem conexão mostra Nenhuma rede conectada.', async () => {
    prepara(SEM_CONEXAO)
    renderSecao()
    expect(await screen.findByRole('heading', { name: 'Redes sociais' })).toBeInTheDocument()
    expect(screen.getByText('Nenhuma rede conectada.')).toBeInTheDocument()
  })

  it('conectada mostra Facebook com a Página e Instagram com o @', async () => {
    prepara(CONECTADA)
    renderSecao()
    expect(await screen.findByText('Facebook: Clínica Vida')).toBeInTheDocument()
    expect(screen.getByText('Instagram: @clinicavida')).toBeInTheDocument()
    expect(screen.queryByText('Nenhuma rede conectada.')).not.toBeInTheDocument()
  })

  it('Página sem Instagram mostra o aviso do Instagram profissional', async () => {
    prepara(SEM_INSTAGRAM)
    renderSecao()
    expect(await screen.findByText('Facebook: Clínica Vida')).toBeInTheDocument()
    expect(screen.getByText('Instagram: esta Página não tem Instagram profissional ligado.')).toBeInTheDocument()
  })

  it('motivo flag não mostra a seção', async () => {
    prepara({ disponivel: false, motivo: 'flag' })
    renderSecao()
    await acessosLidos()
    await waitFor(() => expect(redesApi.situacao).toHaveBeenCalled())
    await act(async () => {})
    expect(screen.queryByRole('heading', { name: 'Redes sociais' })).not.toBeInTheDocument()
    expect(screen.queryByText('Nenhuma rede conectada.')).not.toBeInTheDocument()
  })

  it('chamada que falha não mostra a seção', async () => {
    prepara(new Error('boom'))
    renderSecao()
    await acessosLidos()
    await waitFor(() => expect(redesApi.situacao).toHaveBeenCalled())
    await act(async () => {})
    expect(screen.queryByRole('heading', { name: 'Redes sociais' })).not.toBeInTheDocument()
    expect(screen.queryByText('Nenhuma rede conectada.')).not.toBeInTheDocument()
  })

  it('motivo plano mostra o aviso e o link Conhecer os planos, sem botão de conectar', async () => {
    prepara({ disponivel: false, motivo: 'plano' })
    renderSecao()
    expect(await screen.findByText('Publicar nas redes faz parte dos planos pagos.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Conhecer os planos' })).toHaveAttribute('href', 'https://unumpeople.app/blog#plano')
    await acessosLidos()
    expect(screen.queryByRole('button', { name: 'Conectar Facebook e Instagram' })).not.toBeInTheDocument()
  })

  it('motivo config mostra o aviso, sem botão de conectar', async () => {
    prepara({ disponivel: false, motivo: 'config' })
    renderSecao()
    expect(await screen.findByText('A conexão com as redes ainda não está disponível.')).toBeInTheDocument()
    await acessosLidos()
    expect(screen.queryByRole('button', { name: 'Conectar Facebook e Instagram' })).not.toBeInTheDocument()
  })

  it('com blog.config.gerir e sem conexão mostra Conectar Facebook e Instagram', async () => {
    prepara(SEM_CONEXAO)
    renderSecao()
    expect(await screen.findByRole('button', { name: 'Conectar Facebook e Instagram' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Desconectar' })).not.toBeInTheDocument()
  })

  it('com blog.config.gerir e com conexão mostra Desconectar', async () => {
    prepara(CONECTADA)
    renderSecao()
    expect(await screen.findByRole('button', { name: 'Desconectar' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Conectar Facebook e Instagram' })).not.toBeInTheDocument()
  })

  it('sem blog.config.gerir e sem conexão mostra só a situação', async () => {
    prepara(SEM_CONEXAO, SO_VER)
    renderSecao()
    expect(await screen.findByText('Nenhuma rede conectada.')).toBeInTheDocument()
    await acessosLidos()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('sem blog.config.gerir e com conexão mostra só a situação', async () => {
    prepara(CONECTADA, SO_VER)
    renderSecao()
    expect(await screen.findByText('Facebook: Clínica Vida')).toBeInTheDocument()
    await acessosLidos()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('meta.caida mostra a conexão caída e o botão de conectar', async () => {
    prepara({ ...CONECTADA, meta: { conectada: true, caida: true, pagina: 'Clínica Vida', instagram: 'clinicavida' } })
    renderSecao()
    expect(await screen.findByText('A conexão com o Facebook caiu. Conecte de novo.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Conectar Facebook e Instagram' })).toBeInTheDocument()
  })

  it('Conectar guarda o state na sessão e leva ao diálogo da Meta com o mesmo state', async () => {
    prepara(SEM_CONEXAO)
    renderSecao()
    await userEvent.click(await screen.findByRole('button', { name: 'Conectar Facebook e Instagram' }))
    expect(navegarPara).toHaveBeenCalledTimes(1)
    const url = new URL(comoMock(navegarPara).mock.calls[0][0] as string)
    expect(`${url.origin}${url.pathname}`).toBe('https://www.facebook.com/v27.0/dialog/oauth')
    expect(url.searchParams.get('client_id')).toBe('app-123')
    expect(url.searchParams.get('redirect_uri')).toBe(`${window.location.origin}/configuracoes/redes/callback`)
    const state = url.searchParams.get('state')
    expect(state).toBeTruthy()
    const guardados = Object.keys(window.sessionStorage).map((k) => window.sessionStorage.getItem(k))
    expect(guardados).toContain(state)
  })

  it('Conectar gera um state diferente a cada uso', async () => {
    prepara(SEM_CONEXAO)
    renderSecao()
    const botao = await screen.findByRole('button', { name: 'Conectar Facebook e Instagram' })
    await userEvent.click(botao)
    await userEvent.click(botao)
    expect(navegarPara).toHaveBeenCalledTimes(2)
    const states = comoMock(navegarPara).mock.calls.map((c) => new URL(c[0] as string).searchParams.get('state') ?? '')
    expect(states[0]).not.toBe(states[1])
    expect(states[0].length).toBeGreaterThanOrEqual(32)
    expect(states[1].length).toBeGreaterThanOrEqual(32)
  })

  it('Desconectar confirmado chama DELETE e volta a Nenhuma rede conectada.', async () => {
    let atual = CONECTADA
    comoMock(redesApi.situacao).mockImplementation(async () => atual)
    comoMock(redesApi.desconectar).mockImplementation(async () => {
      atual = SEM_CONEXAO
    })
    comoMock(acessosApi.get).mockResolvedValue(GERIR)
    renderSecao()
    await userEvent.click(await screen.findByRole('button', { name: 'Desconectar' }))
    expect(screen.getByText('Desconectar o Facebook e o Instagram deste blog?')).toBeInTheDocument()
    expect(redesApi.desconectar).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Sim, desconectar' }))
    await waitFor(() => expect(redesApi.desconectar).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Nenhuma rede conectada.')).toBeInTheDocument()
    expect(screen.queryByText('Facebook: Clínica Vida')).not.toBeInTheDocument()
  })

  it('Desconectar sem confirmar não chama a API', async () => {
    prepara(CONECTADA)
    renderSecao()
    await userEvent.click(await screen.findByRole('button', { name: 'Desconectar' }))
    expect(screen.getByText('Desconectar o Facebook e o Instagram deste blog?')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(redesApi.desconectar).not.toHaveBeenCalled()
    expect(screen.queryByText('Desconectar o Facebook e o Instagram deste blog?')).not.toBeInTheDocument()
    expect(screen.getByText('Facebook: Clínica Vida')).toBeInTheDocument()
  })
})
