import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import EditPostPage from './page'
import { acessosApi, blogApi, configApi, type MeusAcessos, type Post } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ id: 'post-1' }),
  usePathname: () => '/posts/post-1/edit',
}))

vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...real,
    acessosApi: { get: vi.fn() },
    configApi: { get: vi.fn() },
    blogApi: { getPost: vi.fn(), updatePost: vi.fn(), publishPost: vi.fn() },
  }
})

const editor: MeusAcessos = {
  tenant_id: 'tenant-1',
  operador: false,
  ferramentas: [
    {
      id: 'blog',
      nome: 'Blog',
      contratada: true,
      papel: { id: 'editor', nome: 'Editor', sistema: true, implicito: false },
      permissoes: ['blog.post.ver', 'blog.post.criar', 'blog.post.editar_proprio', 'blog.post.editar_qualquer', 'blog.post.publicar'],
    },
  ],
}

function post(comments_enabled: boolean): Post {
  return {
    id: 'post-1',
    title: 'Como cuidar da ansiedade',
    slug: 'como-cuidar-da-ansiedade',
    excerpt: 'Um resumo com mais de dez caracteres.',
    content_md: 'Conteúdo do post com mais de vinte caracteres.',
    status: 'DRAFT',
    author_id: 'sub-ana',
    tags: [],
    comments_enabled,
    created_at: '2026-10-01T12:00:00Z',
    updated_at: '2026-10-01T12:00:00Z',
  }
}

function renderEdicao() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <EditPostPage />
    </QueryClientProvider>,
  )
}

const OPCAO = 'Permitir comentários neste post'

describe('Editar post: comentários', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: 'tok', activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true })
    vi.mocked(acessosApi.get).mockResolvedValue(editor)
    vi.mocked(configApi.get).mockResolvedValue({ comentarios_modo: 'aprovar', comentarios_novos: 0 })
    vi.mocked(blogApi.updatePost).mockResolvedValue({} as never)
  })

  it('a opção reflete o comments_enabled que a API devolve', async () => {
    vi.mocked(blogApi.getPost).mockResolvedValue(post(true))
    const { unmount } = renderEdicao()
    expect(await screen.findByRole('checkbox', { name: OPCAO })).toBeChecked()
    unmount()

    vi.mocked(blogApi.getPost).mockResolvedValue(post(false))
    renderEdicao()
    expect(await screen.findByRole('checkbox', { name: OPCAO })).not.toBeChecked()
  })

  it('no modo desligados salvar mantém o comments_enabled que o post tinha', async () => {
    vi.mocked(configApi.get).mockResolvedValue({ comentarios_modo: 'desligados', comentarios_novos: 0 })
    for (const valor of [false, true]) {
      vi.mocked(blogApi.updatePost).mockClear()
      vi.mocked(blogApi.getPost).mockResolvedValue(post(valor))
      const user = userEvent.setup()
      const { unmount } = renderEdicao()
      await user.click(await screen.findByRole('button', { name: /^Salvar Post$/i }))
      await waitFor(() => expect(blogApi.updatePost).toHaveBeenCalled())
      expect(screen.queryByText(OPCAO)).not.toBeInTheDocument()
      expect(vi.mocked(blogApi.updatePost).mock.calls[0][1]).toMatchObject({ comments_enabled: valor })
      unmount()
    }
  })

  it('desmarcar e salvar manda comments_enabled false no updatePost', async () => {
    vi.mocked(blogApi.getPost).mockResolvedValue(post(true))
    const user = userEvent.setup()
    renderEdicao()
    await user.click(await screen.findByRole('checkbox', { name: OPCAO }))
    await user.click(screen.getByRole('button', { name: /^Salvar Post$/i }))

    await waitFor(() => expect(blogApi.updatePost).toHaveBeenCalled())
    expect(vi.mocked(blogApi.updatePost).mock.calls[0][1]).toMatchObject({ comments_enabled: false })
  })

  it('com a configuração ilegível a opção some e o valor do post é mantido', async () => {
    vi.mocked(configApi.get).mockRejectedValue(new Error('falhou'))
    vi.mocked(blogApi.getPost).mockResolvedValue(post(false))
    const user = userEvent.setup()
    renderEdicao()
    await user.click(await screen.findByRole('button', { name: /^Salvar Post$/i }))

    await waitFor(() => expect(blogApi.updatePost).toHaveBeenCalled())
    expect(screen.queryByText(OPCAO)).not.toBeInTheDocument()
    expect(vi.mocked(blogApi.updatePost).mock.calls[0][1]).toMatchObject({ comments_enabled: false })
  })
})
