import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import EditPostPage from './page'
import { acessosApi, blogApi, redesApi, type MeusAcessos, type Post, type RedesDoPost, type SituacaoDasRedes } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'
import { comoMock } from '@/test/mocks'

// plano blog-redes S2 AC 1, 2, 10 e 11: a janela abre depois de publicar no editor.

const push = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useParams: () => ({ id: 'post-1' }),
  usePathname: () => '/posts/post-1/edit',
}))

vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...real,
    acessosApi: { get: vi.fn() },
    blogApi: { getPost: vi.fn(), updatePost: vi.fn(), publishPost: vi.fn() },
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
      permissoes: ['blog.post.ver', 'blog.post.criar', 'blog.post.editar_proprio', 'blog.post.editar_qualquer', 'blog.post.publicar'],
    },
  ],
}

const CONECTADA: SituacaoDasRedes = {
  disponivel: true,
  motivo: '',
  meta_app_id: 'app-123',
  meta: { conectada: true, caida: false, pagina: 'Clínica Vida', instagram: 'clinicavida' },
}

const REDES_DO_POST: RedesDoPost = {
  facebook: { conectado: true, publicado_em: null },
  instagram: { conectado: true, publicado_em: null, capa_pronta: true },
  legendas: { facebook: 'Legenda do Facebook', instagram: 'Legenda do Instagram' },
}

function post(status: Post['status']): Post {
  return {
    id: 'post-1',
    title: 'Como cuidar da ansiedade',
    slug: 'como-cuidar-da-ansiedade',
    excerpt: 'Um resumo com mais de dez caracteres.',
    content_md: 'Conteúdo do post com mais de vinte caracteres.',
    status,
    author_id: 'sub-ana',
    tags: [],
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

async function salvarEPublicar(rascunho = true) {
  comoMock(blogApi.getPost).mockResolvedValue(post(rascunho ? 'DRAFT' : 'PUBLISHED'))
  const user = userEvent.setup()
  renderEdicao()
  await user.click(await screen.findByRole('button', { name: /Salvar e Publicar/i }))
  return user
}

describe('Editar post: Publicar nas redes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: 'tok', activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true })
    comoMock(acessosApi.get).mockResolvedValue(editor)
    comoMock(blogApi.updatePost).mockImplementation(async (id: string, dados: Partial<Post>) => ({ ...post('DRAFT'), ...dados, id }))
    comoMock(blogApi.publishPost).mockResolvedValue({ message: 'Post published successfully' })
    comoMock(redesApi.situacao).mockResolvedValue(CONECTADA)
    comoMock(redesApi.doPost).mockResolvedValue(REDES_DO_POST)
  })

  it('rascunho publicado com rede conectada abre a janela só depois de publicar', async () => {
    let publicou: () => void = () => {}
    comoMock(blogApi.publishPost).mockReturnValue(new Promise((resolve) => { publicou = () => resolve({ message: 'ok' }) }))
    await salvarEPublicar()

    await waitFor(() => expect(blogApi.publishPost).toHaveBeenCalledWith('post-1'))
    expect(screen.queryByRole('dialog', { name: 'Publicar nas redes' })).not.toBeInTheDocument()
    publicou()

    expect(await screen.findByRole('dialog', { name: 'Publicar nas redes' })).toBeInTheDocument()
    await waitFor(() => expect(redesApi.doPost).toHaveBeenCalledWith('post-1'))
    expect(push).not.toHaveBeenCalled()
  })

  it('sem rede conectada vai para a lista sem janela', async () => {
    comoMock(redesApi.situacao).mockResolvedValue({ ...CONECTADA, meta: { conectada: false, caida: false, pagina: '', instagram: '' } })
    await salvarEPublicar()
    await waitFor(() => expect(push).toHaveBeenCalledWith('/posts'))
    expect(screen.queryByRole('dialog', { name: 'Publicar nas redes' })).not.toBeInTheDocument()
  })

  it('redes indisponíveis vai para a lista sem janela', async () => {
    comoMock(redesApi.situacao).mockResolvedValue({ disponivel: false, motivo: 'plano' })
    await salvarEPublicar()
    await waitFor(() => expect(push).toHaveBeenCalledWith('/posts'))
    expect(screen.queryByRole('dialog', { name: 'Publicar nas redes' })).not.toBeInTheDocument()
  })

  it('conexão caída vai para a lista sem janela', async () => {
    comoMock(redesApi.situacao).mockResolvedValue({ ...CONECTADA, meta: { conectada: true, caida: true, pagina: 'Clínica Vida', instagram: '' } })
    await salvarEPublicar()
    await waitFor(() => expect(push).toHaveBeenCalledWith('/posts'))
    expect(screen.queryByRole('dialog', { name: 'Publicar nas redes' })).not.toBeInTheDocument()
  })

  it('falha ao ler as redes vai para a lista sem janela', async () => {
    comoMock(redesApi.situacao).mockRejectedValue(new Error('boom'))
    await salvarEPublicar()
    await waitFor(() => expect(push).toHaveBeenCalledWith('/posts'))
    expect(screen.queryByRole('dialog', { name: 'Publicar nas redes' })).not.toBeInTheDocument()
  })

  it('publicação que falha não abre a janela', async () => {
    comoMock(blogApi.publishPost).mockRejectedValue(new Error('forbidden'))
    await salvarEPublicar()

    expect(await screen.findByText(/As alterações foram salvas, mas o post não foi publicado\./)).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Publicar nas redes' })).not.toBeInTheDocument()
    expect(redesApi.doPost).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })

  it('post já publicado só salva e não abre a janela', async () => {
    await salvarEPublicar(false)
    await waitFor(() => expect(push).toHaveBeenCalledWith('/posts'))
    expect(blogApi.publishPost).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Publicar nas redes' })).not.toBeInTheDocument()
  })

  it('Salvar Post não abre a janela', async () => {
    comoMock(blogApi.getPost).mockResolvedValue(post('DRAFT'))
    const user = userEvent.setup()
    renderEdicao()
    await user.click(await screen.findByRole('button', { name: /^Salvar Post$/i }))

    await waitFor(() => expect(push).toHaveBeenCalledWith('/posts'))
    expect(blogApi.publishPost).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Publicar nas redes' })).not.toBeInTheDocument()
  })

  it('Agora não leva à lista de posts', async () => {
    const user = await salvarEPublicar()
    await screen.findByRole('dialog', { name: 'Publicar nas redes' })
    await user.click(await screen.findByRole('button', { name: 'Agora não' }))

    expect(redesApi.publicar).not.toHaveBeenCalled()
    expect(push).toHaveBeenCalledWith('/posts')
  })

  it('Fechar depois do resultado leva à lista de posts', async () => {
    comoMock(redesApi.publicar).mockResolvedValue({ facebook: { ok: true, url: 'https://www.facebook.com/1_2' }, instagram: null })
    const user = await salvarEPublicar()
    await user.click(await screen.findByRole('checkbox', { name: 'Facebook' }))
    await user.click(screen.getByRole('button', { name: 'Publicar nas redes' }))
    await screen.findByText('Publicado no Facebook')
    expect(push).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Fechar' }))

    expect(push).toHaveBeenCalledWith('/posts')
  })
})
