import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'

import PostsPage from './page'
import { useAuthStore } from '@/store/useAuthStore'

// spec: blog-gratuito BGR-26 (endereço), BGR-27 (primeiro acesso).

vi.mock('next/navigation', () => ({ usePathname: () => '/posts' }))
vi.mock('@/lib/pkce', () => ({ logoutFromHostedUI: vi.fn() }))
vi.mock('@/components/TenantSwitcher', () => ({ default: () => <div>Empresa</div> }))

const fetchMock = vi.fn()

const COMPLETA = ['blog.post.ver', 'blog.post.criar', 'blog.config.gerir']

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })
}

function api(opcoes: { endereco?: string; permissoes?: string[]; posts?: unknown[]; configFalha?: boolean }) {
  const { endereco = '', permissoes = COMPLETA, posts = [], configFalha = false } = opcoes
  fetchMock.mockImplementation(async (url: string) => {
    const u = String(url)
    if (u.includes('/me/acessos')) {
      return resposta({
        tenant_id: 'tenant-1',
        operador: false,
        ferramentas: [{ id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p', nome: 'P', sistema: false, implicito: false }, permissoes }],
      })
    }
    if (u.includes('/admin/blog/config')) {
      if (configFalha) return resposta({ error: 'falha_interna' }, 500)
      return resposta({ comentarios_modo: 'desligados', comentarios_novos: 0, endereco, gratuito: !!endereco, imagens_usadas_bytes: 0 })
    }
    if (u.includes('/admin/blog/posts')) return resposta({ posts })
    return resposta({}, 404)
  })
}

function renderTela() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <PostsPage />
    </QueryClientProvider>,
  )
}

const POST = { id: 'p1', title: 'Primeiro', status: 'PUBLISHED', created_at: '2026-01-01T00:00:00Z', author_id: 'u', tags: [], excerpt: '' }

describe('Lista de posts: endereço do blog', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    useAuthStore.setState({ token: 'tok', activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('mostra Seu blog como link em nova aba', async () => {
    api({ endereco: 'meu-blog.unumblog.app', posts: [POST] })
    renderTela()
    const link = await screen.findByRole('link', { name: 'Seu blog: meu-blog.unumblog.app' })
    expect(link).toHaveAttribute('href', 'https://meu-blog.unumblog.app')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('lista vazia convida a escrever o primeiro post', async () => {
    api({ endereco: 'meu-blog.unumblog.app' })
    const a = renderTela()
    expect(await screen.findByText('Escreva seu primeiro post')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Novo post' })).toHaveAttribute('href', '/posts/new')
    a.unmount()

    api({ endereco: 'meu-blog.unumblog.app', permissoes: ['blog.post.ver'] })
    renderTela()
    expect(await screen.findByText('Escreva seu primeiro post')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Novo post' })).not.toBeInTheDocument()
  })

  it('sem endereço a lista fica como hoje', async () => {
    api({ endereco: '' })
    renderTela()
    expect(await screen.findByText('Nenhum post encontrado')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Criar meu primeiro Post' })).toBeInTheDocument()
    expect(screen.queryByText(/Seu blog:/)).not.toBeInTheDocument()
    expect(screen.queryByText('Escreva seu primeiro post')).not.toBeInTheDocument()
  })

  it('filtro sem resultado não convida ao primeiro post', async () => {
    api({ endereco: 'meu-blog.unumblog.app', posts: [POST] })
    renderTela()
    await screen.findByText('Primeiro')
    await userEvent.type(screen.getByLabelText('Buscar post pelo título'), 'zzz')
    expect(await screen.findByText('Nenhum post encontrado')).toBeInTheDocument()
    expect(screen.queryByText('Escreva seu primeiro post')).not.toBeInTheDocument()
  })

  it('filtro Rascunhos sem posts mostra Nenhum post encontrado', async () => {
    api({ endereco: 'meu-blog.unumblog.app', posts: [] })
    renderTela()
    await screen.findByText('Escreva seu primeiro post')
    await userEvent.click(screen.getByRole('button', { name: 'Rascunhos' }))
    expect(await screen.findByText('Nenhum post encontrado')).toBeInTheDocument()
    expect(screen.queryByText('Escreva seu primeiro post')).not.toBeInTheDocument()
  })

  it('falha da configuração não derruba a lista', async () => {
    api({ posts: [POST], configFalha: true })
    renderTela()
    expect(await screen.findByText('Primeiro')).toBeInTheDocument()
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/admin/blog/config'))).toBe(true))
    expect(screen.queryByText(/Seu blog:/)).not.toBeInTheDocument()
  })
})
