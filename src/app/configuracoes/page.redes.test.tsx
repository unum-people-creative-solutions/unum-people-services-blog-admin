import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import ConfiguracoesPage from './page'
import { acessosApi, configApi, redesApi, type MeusAcessos, type SituacaoDasRedes } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'
import { comoMock } from '@/test/mocks'

// plano blog-redes S1 AC 1: a tela de configurações monta a seção das redes.

vi.mock('next/navigation', () => ({ usePathname: () => '/configuracoes' }))
vi.mock('@/lib/pkce', () => ({ logoutFromHostedUI: vi.fn() }))
vi.mock('@/components/TenantSwitcher', () => ({ default: () => <div>Empresa</div> }))
vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...real,
    acessosApi: { get: vi.fn() },
    configApi: { get: vi.fn(), put: vi.fn() },
    redesApi: { situacao: vi.fn(), desconectar: vi.fn() },
  }
})

const acessos: MeusAcessos = {
  tenant_id: 'tenant-1',
  operador: false,
  ferramentas: [
    { id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p', nome: 'P', sistema: false, implicito: false }, permissoes: ['blog.post.ver', 'blog.config.gerir'] },
  ],
}

const SEM_CONEXAO: SituacaoDasRedes = { disponivel: true, motivo: '', meta_app_id: 'app-1', meta: { conectada: false, caida: false, pagina: '', instagram: '' } }
const DA_OUTRA: SituacaoDasRedes = { disponivel: true, motivo: '', meta_app_id: 'app-1', meta: { conectada: true, caida: false, pagina: 'Padaria Nova', instagram: 'padarianova' } }

function renderTela() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ConfiguracoesPage />
    </QueryClientProvider>,
  )
}

describe('Configurações: Redes sociais', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    comoMock(acessosApi.get).mockResolvedValue(acessos)
    comoMock(configApi.get).mockResolvedValue({ comentarios_modo: 'desligados', comentarios_novos: 0 })
  })

  it('a tela mostra a seção Redes sociais quando a API diz disponivel', async () => {
    comoMock(redesApi.situacao).mockResolvedValue(SEM_CONEXAO)
    renderTela()
    expect(await screen.findByRole('heading', { name: 'Redes sociais' })).toBeInTheDocument()
    expect(screen.getByText('Nenhuma rede conectada.')).toBeInTheDocument()
  })

  it('trocar de empresa lê as redes da nova empresa', async () => {
    comoMock(redesApi.situacao).mockImplementation(async () =>
      useAuthStore.getState().activeTenantId === 'tenant-2' ? DA_OUTRA : SEM_CONEXAO,
    )
    renderTela()
    expect(await screen.findByText('Nenhuma rede conectada.')).toBeInTheDocument()
    useAuthStore.setState({ activeTenantId: 'tenant-2', activeTenantName: 'Padaria' })
    expect(await screen.findByText('Facebook: Padaria Nova')).toBeInTheDocument()
    expect(screen.queryByText('Nenhuma rede conectada.')).not.toBeInTheDocument()
    await waitFor(() => expect(redesApi.situacao).toHaveBeenCalledTimes(2))
  })
})
