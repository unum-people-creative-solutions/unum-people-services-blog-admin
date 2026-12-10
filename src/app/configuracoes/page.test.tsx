import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import ConfiguracoesPage from './page'
import { acessosApi, configApi, ErroDaApi, type ConfigDoBlog, type MeusAcessos } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'

// spec: blog-comentarios COM-15, COM-16, COM-18 (tela de configurações).

vi.mock('next/navigation', () => ({ usePathname: () => '/configuracoes' }))
vi.mock('@/lib/pkce', () => ({ logoutFromHostedUI: vi.fn() }))
vi.mock('@/components/TenantSwitcher', () => ({ default: () => <div>Empresa</div> }))
vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...real, acessosApi: { get: vi.fn() }, configApi: { get: vi.fn(), put: vi.fn() } }
})

const EDITOR = ['blog.post.ver', 'blog.post.criar', 'blog.comentario.moderar', 'blog.config.gerir']
const REVISOR = ['blog.post.ver', 'blog.comentario.moderar']

function acessos(blog: string[]): MeusAcessos {
  return {
    tenant_id: 'tenant-1',
    operador: false,
    ferramentas: [
      { id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p-x', nome: 'Papel', sistema: false, implicito: false }, permissoes: blog },
    ],
  }
}

function renderTela() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ConfiguracoesPage />
    </QueryClientProvider>,
  )
}

const OPCOES = { desligados: 'Desligados', publicar: 'Publicar na hora', aprovar: 'Só depois da aprovação' } as const

describe('Tela de configurações', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(EDITOR))
    vi.mocked(configApi.get).mockResolvedValue({ comentarios_modo: 'desligados', comentarios_novos: 0 })
  })

  it('marca a opção do modo que a API devolve, nos três modos', async () => {
    for (const modo of ['desligados', 'publicar', 'aprovar'] as const) {
      vi.mocked(configApi.get).mockResolvedValue({ comentarios_modo: modo, comentarios_novos: 0 })
      const { unmount } = renderTela()
      expect(await screen.findByRole('heading', { name: 'Comentários' })).toBeInTheDocument()
      for (const [chave, rotulo] of Object.entries(OPCOES)) {
        const radio = await screen.findByRole('radio', { name: rotulo })
        if (chave === modo) expect(radio).toBeChecked()
        else expect(radio).not.toBeChecked()
      }
      unmount()
    }
  })

  it('Salvar manda o modo escolhido e mostra Configurações salvas.', async () => {
    vi.mocked(configApi.put).mockResolvedValue({ comentarios_modo: 'aprovar', comentarios_novos: 0 })
    renderTela()
    await userEvent.click(await screen.findByRole('radio', { name: 'Só depois da aprovação' }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('Configurações salvas.')).toBeInTheDocument()
    expect(configApi.put).toHaveBeenCalledTimes(1)
    expect(configApi.put).toHaveBeenCalledWith('aprovar')
    expect(screen.getByRole('radio', { name: 'Só depois da aprovação' })).toBeChecked()
  })

  it('PUT que falha mostra a mensagem do erro e volta ao modo gravado', async () => {
    vi.mocked(configApi.put).mockRejectedValue(new ErroDaApi('config_invalida', 400))
    renderTela()
    await userEvent.click(await screen.findByRole('radio', { name: 'Publicar na hora' }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('config_invalida')).toBeInTheDocument()
    expect(screen.queryByText('Configurações salvas.')).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Desligados' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Publicar na hora' })).not.toBeChecked()
  })

  it('GET que falha mostra o aviso e Tentar de novo, sem opções', async () => {
    vi.mocked(configApi.get).mockRejectedValue(new Error('HTTP error! status: 500'))
    renderTela()
    expect(await screen.findByText('Não foi possível carregar as configurações.')).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    const antes = vi.mocked(configApi.get).mock.calls.length
    vi.mocked(configApi.get).mockResolvedValue({ comentarios_modo: 'publicar', comentarios_novos: 0 })
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => expect(vi.mocked(configApi.get).mock.calls.length).toBeGreaterThan(antes))
    expect(await screen.findByRole('radio', { name: 'Publicar na hora' })).toBeChecked()
  })

  it('sem blog.config.gerir mostra o aviso de acesso e nenhuma opção', async () => {
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(REVISOR))
    renderTela()
    expect(await screen.findByText('Você não tem acesso às configurações deste blog.')).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument()
  })

  it('trocar de empresa recarrega a configuração no menu e na tela', async () => {
    const porEmpresa: Record<string, ConfigDoBlog> = {
      'tenant-1': { comentarios_modo: 'desligados', comentarios_novos: 0 },
      'tenant-2': { comentarios_modo: 'aprovar', comentarios_novos: 5 },
    }
    vi.mocked(configApi.get).mockImplementation(async () => porEmpresa[useAuthStore.getState().activeTenantId as string])
    renderTela()
    expect(await screen.findByRole('radio', { name: 'Desligados' })).toBeChecked()
    const link = await screen.findByRole('link', { name: /Comentários/ })
    expect(link.textContent).toBe('Comentários')
    const antes = vi.mocked(configApi.get).mock.calls.length

    act(() => useAuthStore.setState({ activeTenantId: 'tenant-2', activeTenantName: 'Outra' }))

    await waitFor(() => expect(screen.getByRole('radio', { name: 'Só depois da aprovação' })).toBeChecked())
    expect(vi.mocked(configApi.get).mock.calls.length).toBeGreaterThan(antes)
    await waitFor(() => expect(screen.getByRole('link', { name: /Comentários/ })).toHaveTextContent('5'))
  })
})
