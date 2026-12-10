import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import MenuDoPainel from './MenuDoPainel'
import { acessosApi, configApi, type MeusAcessos } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'

// spec: blog-comentarios COM-34, COM-35 (menu do painel).

vi.mock('next/navigation', () => ({ usePathname: () => '/posts' }))
vi.mock('@/lib/pkce', () => ({ logoutFromHostedUI: vi.fn() }))
vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...real, acessosApi: { get: vi.fn() }, configApi: { get: vi.fn(), put: vi.fn() } }
})

const EDITOR = ['blog.post.ver', 'blog.post.criar', 'blog.post.editar_proprio', 'blog.post.editar_qualquer', 'blog.post.publicar', 'blog.post.excluir', 'blog.midia.enviar', 'blog.comentario.moderar', 'blog.config.gerir']
const REVISOR = ['blog.post.ver', 'blog.comentario.moderar']
const REDATOR = ['blog.post.ver', 'blog.post.criar', 'blog.post.editar_proprio', 'blog.midia.enviar']

function acessos(blog: string[]): MeusAcessos {
  return {
    tenant_id: 'tenant-1',
    operador: false,
    ferramentas: [
      { id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p-x', nome: 'Papel', sistema: false, implicito: false }, permissoes: blog },
    ],
  }
}

function renderMenu() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MenuDoPainel />
    </QueryClientProvider>,
  )
}

describe('MenuDoPainel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    vi.mocked(configApi.get).mockResolvedValue({ comentarios_modo: 'aprovar', comentarios_novos: 0 })
  })

  it('Comentários leva a /comentarios e só aparece com blog.comentario.moderar', async () => {
    for (const [permissoes, aparece] of [[EDITOR, true], [REVISOR, true], [REDATOR, false]] as const) {
      vi.mocked(acessosApi.get).mockResolvedValue(acessos([...permissoes]))
      const { unmount } = renderMenu()
      expect(await screen.findByRole('link', { name: 'Posts' })).toBeInTheDocument()
      if (aparece) {
        expect(await screen.findByRole('link', { name: /Comentários/ })).toHaveAttribute('href', '/comentarios')
      } else {
        await waitFor(() => expect(configApi.get).toHaveBeenCalled())
        expect(screen.queryByRole('link', { name: /Comentários/ })).not.toBeInTheDocument()
      }
      unmount()
    }
  })

  it('Configurações leva a /configuracoes e só aparece com blog.config.gerir', async () => {
    for (const [permissoes, aparece] of [[EDITOR, true], [REVISOR, false], [REDATOR, false]] as const) {
      vi.mocked(acessosApi.get).mockResolvedValue(acessos([...permissoes]))
      const { unmount } = renderMenu()
      expect(await screen.findByRole('link', { name: 'Posts' })).toBeInTheDocument()
      if (aparece) {
        expect(await screen.findByRole('link', { name: 'Configurações' })).toHaveAttribute('href', '/configuracoes')
      } else {
        await waitFor(() => expect(configApi.get).toHaveBeenCalled())
        expect(screen.queryByRole('link', { name: 'Configurações' })).not.toBeInTheDocument()
      }
      unmount()
    }
  })

  it('Comentários mostra o número de novos quando é maior que zero', async () => {
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(REVISOR))
    vi.mocked(configApi.get).mockResolvedValue({ comentarios_modo: 'aprovar', comentarios_novos: 3 })
    const { unmount } = renderMenu()
    const link = await screen.findByRole('link', { name: /Comentários/ })
    await waitFor(() => expect(link).toHaveTextContent('3'))
    unmount()

    vi.mocked(configApi.get).mockResolvedValue({ comentarios_modo: 'aprovar', comentarios_novos: 0 })
    renderMenu()
    const semNumero = await screen.findByRole('link', { name: /Comentários/ })
    await waitFor(() => expect(configApi.get).toHaveBeenCalledTimes(2))
    expect(semNumero.textContent).toBe('Comentários')
  })

  it('config ilegível: o menu segue com os itens da permissão e sem número', async () => {
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(EDITOR))
    vi.mocked(configApi.get).mockRejectedValue(new Error('HTTP error! status: 500'))
    renderMenu()
    expect(await screen.findByRole('link', { name: 'Posts' })).toBeInTheDocument()
    const comentarios = await screen.findByRole('link', { name: /Comentários/ })
    expect(await screen.findByRole('link', { name: 'Configurações' })).toBeInTheDocument()
    await waitFor(() => expect(configApi.get).toHaveBeenCalled())
    expect(comentarios.textContent).toBe('Comentários')
  })
})
