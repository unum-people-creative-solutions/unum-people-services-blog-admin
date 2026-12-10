import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import ConfiguracoesPage from './page'
import { acessosApi, configApi, type MeusAcessos } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'

// spec: blog-gratuito BGR-26 (endereço na tela de configurações).

vi.mock('next/navigation', () => ({ usePathname: () => '/configuracoes' }))
vi.mock('@/lib/pkce', () => ({ logoutFromHostedUI: vi.fn() }))
vi.mock('@/components/TenantSwitcher', () => ({ default: () => <div>Empresa</div> }))
vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...real, acessosApi: { get: vi.fn() }, configApi: { get: vi.fn(), put: vi.fn() } }
})

const acessos: MeusAcessos = {
  tenant_id: 'tenant-1',
  operador: false,
  ferramentas: [
    { id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p', nome: 'P', sistema: false, implicito: false }, permissoes: ['blog.post.ver', 'blog.config.gerir'] },
  ],
}

function renderTela() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ConfiguracoesPage />
    </QueryClientProvider>,
  )
}

function config(endereco: string) {
  vi.mocked(configApi.get).mockResolvedValue({
    comentarios_modo: 'desligados',
    comentarios_novos: 0,
    endereco,
    gratuito: !!endereco,
    imagens_usadas_bytes: 0,
  })
}

describe('Configurações: endereço do blog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    vi.mocked(acessosApi.get).mockResolvedValue(acessos)
  })

  it('mostra Seu blog como link em nova aba', async () => {
    config('meu-blog.unumblog.app')
    renderTela()
    const link = await screen.findByRole('link', { name: 'Seu blog: meu-blog.unumblog.app' })
    expect(link).toHaveAttribute('href', 'https://meu-blog.unumblog.app')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('sem endereço não mostra Seu blog', async () => {
    config('')
    renderTela()
    await screen.findByRole('heading', { name: 'Comentários' })
    expect(screen.queryByText(/Seu blog:/)).not.toBeInTheDocument()
  })
})
