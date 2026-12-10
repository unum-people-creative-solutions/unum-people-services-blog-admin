import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import NewPostPage from './page'
import { acessosApi, blogApi, configApi, type MeusAcessos } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/posts/new',
}))

vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...real,
    acessosApi: { get: vi.fn() },
    configApi: { get: vi.fn() },
    blogApi: { createPost: vi.fn() },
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

function renderNovo() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <NewPostPage />
    </QueryClientProvider>,
  )
}

async function preencher(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Título do Post'), 'Como cuidar da ansiedade')
  await user.type(screen.getByLabelText('Resumo (Excerpt)'), 'Um resumo com mais de dez caracteres.')
  await user.type(document.getElementById('content-textarea') as HTMLTextAreaElement, 'Conteúdo do post com mais de vinte caracteres.')
}

describe('Novo post: comentários', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: 'tok', activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true })
    vi.mocked(acessosApi.get).mockResolvedValue(editor)
    vi.mocked(configApi.get).mockResolvedValue({ comentarios_modo: 'publicar', comentarios_novos: 0 })
    vi.mocked(blogApi.createPost).mockResolvedValue({} as never)
  })

  it('abre com Permitir comentários neste post marcada', async () => {
    renderNovo()
    expect(await screen.findByRole('checkbox', { name: 'Permitir comentários neste post' })).toBeChecked()
  })

  it('desmarcar e salvar manda comments_enabled false no createPost', async () => {
    const user = userEvent.setup()
    renderNovo()
    await user.click(await screen.findByRole('checkbox', { name: 'Permitir comentários neste post' }))
    await preencher(user)
    await user.click(screen.getByRole('button', { name: /^Salvar Post$/i }))

    await waitFor(() => expect(blogApi.createPost).toHaveBeenCalled())
    expect(vi.mocked(blogApi.createPost).mock.calls[0][0]).toMatchObject({ comments_enabled: false })
  })
})
