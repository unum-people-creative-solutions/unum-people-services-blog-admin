import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import ComentariosPage from './page'
import { acessosApi, comentariosApi, configApi, type MeusAcessos } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'
import { comoMock } from '@/test/mocks'

// loader-da-marca S4 (C44 e C45): os dois "Carregando…" da tela de comentários ganham o UpLoader de 32 px acima do texto.

vi.mock('next/navigation', () => ({ usePathname: () => '/comentarios' }))
vi.mock('@/lib/pkce', () => ({ logoutFromHostedUI: vi.fn() }))
vi.mock('@/components/TenantSwitcher', () => ({ default: () => <div>Empresa</div> }))
vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...real,
    acessosApi: { get: vi.fn() },
    configApi: { get: vi.fn(), put: vi.fn() },
    comentariosApi: { vistos: vi.fn(), listar: vi.fn() },
  }
})

const REVISOR: MeusAcessos = {
  tenant_id: 'tenant-1',
  operador: false,
  ferramentas: [
    { id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p', nome: 'P', sistema: false, implicito: false }, permissoes: ['blog.post.ver', 'blog.comentario.moderar'] },
  ],
}

function renderTela() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ComentariosPage />
    </QueryClientProvider>,
  )
}

function expectLoader32AcimaDoTexto() {
  const texto = screen.getByText('Carregando…')
  const loader = document.querySelector('svg.up-loader[width="32"]') as SVGElement
  expect(loader).not.toBeNull()
  expect(texto.compareDocumentPosition(loader) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
  expect(loader.parentElement).toBe(texto.parentElement)
  expect(texto.parentElement).toHaveClass('flex-col')
}

describe('Comentários espera', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    comoMock(configApi.get).mockResolvedValue({ comentarios_modo: 'aprovar', comentarios_novos: 0 })
    comoMock(comentariosApi.vistos).mockResolvedValue({ comentarios_novos: 0 })
  })

  it('a lista carregando mostra o UpLoader de 32 px acima do texto', async () => {
    comoMock(acessosApi.get).mockResolvedValue(REVISOR)
    comoMock(comentariosApi.listar).mockReturnValue(new Promise(() => {}))
    renderTela()

    await screen.findByRole('tabpanel')
    expect(await screen.findByText('Carregando…')).toBeInTheDocument()
    expectLoader32AcimaDoTexto()
  })

  it('os acessos carregando mostram o UpLoader de 32 px acima do texto', async () => {
    comoMock(acessosApi.get).mockReturnValue(new Promise(() => {}))
    renderTela()

    expect(await screen.findByText('Carregando…')).toBeInTheDocument()
    expectLoader32AcimaDoTexto()
  })
})
