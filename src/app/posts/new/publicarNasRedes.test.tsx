import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import NewPostPage from './page'
import { acessosApi, blogApi, redesApi, type MeusAcessos, type Post, type RedesDoPost, type SituacaoDasRedes } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'
import { comoMock } from '@/test/mocks'

// plano blog-redes S2 AC 1, 2 e 11: a janela abre depois de publicar um post novo.

const push = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/posts/new',
}))

vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...real,
    acessosApi: { get: vi.fn() },
    blogApi: { createPost: vi.fn() },
    redesApi: { situacao: vi.fn(), doPost: vi.fn(), publicar: vi.fn() },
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
      permissoes: ['blog.post.ver', 'blog.post.criar', 'blog.post.editar_proprio', 'blog.post.publicar'],
    },
  ],
}

const CONECTADA: SituacaoDasRedes = {
  disponivel: true,
  motivo: '',
  meta_app_id: 'app-123',
  meta: { conectada: true, caida: false, pagina: 'Clínica Vida', instagram: '' },
}

const REDES_DO_POST: RedesDoPost = {
  facebook: { conectado: true, publicado_em: null },
  instagram: { conectado: false, publicado_em: null, capa_pronta: false },
  legendas: { facebook: 'Legenda do Facebook', instagram: '' },
}

const CRIADO: Post = {
  id: 'post-novo',
  title: 'Meu primeiro post',
  slug: 'meu-primeiro-post',
  excerpt: 'Um resumo com mais de dez caracteres.',
  status: 'PUBLISHED',
  author_id: 'sub-ana',
  created_at: '2026-12-10T12:00:00Z',
  updated_at: '2026-12-10T12:00:00Z',
}

function renderNovo() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <NewPostPage />
    </QueryClientProvider>,
  )
}

async function preencherEPublicar() {
  const user = userEvent.setup()
  renderNovo()
  await user.type(await screen.findByLabelText('Título do Post'), 'Meu primeiro post')
  await user.type(screen.getByLabelText(/Resumo/i), 'Um resumo com mais de dez caracteres.')
  await user.type(screen.getByPlaceholderText('Digite o conteúdo em Markdown aqui...'), 'Conteúdo do post com mais de vinte caracteres.')
  await user.click(screen.getByRole('button', { name: /Salvar e Publicar/i }))
  return user
}

describe('Novo post: Publicar nas redes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: 'tok', activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true })
    comoMock(acessosApi.get).mockResolvedValue(editor)
    comoMock(blogApi.createPost).mockResolvedValue(CRIADO)
    comoMock(redesApi.situacao).mockResolvedValue(CONECTADA)
    comoMock(redesApi.doPost).mockResolvedValue(REDES_DO_POST)
  })

  it('post novo publicado com rede conectada abre a janela', async () => {
    await preencherEPublicar()

    expect(await screen.findByRole('dialog', { name: 'Publicar nas redes' })).toBeInTheDocument()
    await waitFor(() => expect(redesApi.doPost).toHaveBeenCalledWith('post-novo'))
    expect(blogApi.createPost).toHaveBeenCalledWith(expect.objectContaining({ status: 'PUBLISHED' }))
    expect(push).not.toHaveBeenCalled()
  })

  it('sem rede conectada vai para a lista sem janela', async () => {
    comoMock(redesApi.situacao).mockResolvedValue({ ...CONECTADA, meta: { conectada: false, caida: false, pagina: '', instagram: '' } })
    await preencherEPublicar()

    await waitFor(() => expect(push).toHaveBeenCalledWith('/posts'))
    expect(screen.queryByRole('dialog', { name: 'Publicar nas redes' })).not.toBeInTheDocument()
  })

  it('Agora não leva à lista de posts', async () => {
    const user = await preencherEPublicar()
    await screen.findByRole('dialog', { name: 'Publicar nas redes' })
    await user.click(await screen.findByRole('button', { name: 'Agora não' }))

    expect(redesApi.publicar).not.toHaveBeenCalled()
    expect(push).toHaveBeenCalledWith('/posts')
  })
})
