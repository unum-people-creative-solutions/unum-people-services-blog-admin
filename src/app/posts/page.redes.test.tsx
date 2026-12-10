import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import PostsPage from './page'
import { acessosApi, blogApi, redesApi, type MeusAcessos, type Post, type RedesDoPost, type SituacaoDasRedes } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'
import { comoMock } from '@/test/mocks'

// plano blog-redes S2 AC 1, 2, 11, 12 e 13 (lista de posts).

const push = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/posts',
}))

vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...real,
    acessosApi: { get: vi.fn() },
    blogApi: { listPosts: vi.fn(), deletePost: vi.fn(), publishPost: vi.fn(), unpublishPost: vi.fn() },
    redesApi: { situacao: vi.fn(), doPost: vi.fn(), publicar: vi.fn() },
  }
})

vi.mock('@/components/TenantSwitcher', () => ({ default: () => <div>Empresa</div> }))
vi.mock('@/lib/pkce', () => ({ logoutFromHostedUI: vi.fn() }))

const EDITOR = ['blog.post.ver', 'blog.post.criar', 'blog.post.editar_proprio', 'blog.post.editar_qualquer', 'blog.post.publicar', 'blog.post.excluir', 'blog.midia.enviar']
const SEM_PUBLICAR = ['blog.post.ver', 'blog.post.criar', 'blog.post.editar_proprio', 'blog.post.editar_qualquer']

function acessos(blog: string[]): MeusAcessos {
  return {
    tenant_id: 'tenant-1',
    operador: false,
    ferramentas: [
      { id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p-x', nome: 'Papel', sistema: false, implicito: false }, permissoes: blog },
    ],
  }
}

function post(status: Post['status'], extra: Partial<Post> = {}): Post {
  return {
    id: 'post-1',
    title: 'Como cuidar da ansiedade',
    slug: 'como-cuidar-da-ansiedade',
    excerpt: 'Resumo',
    status,
    author_id: 'sub-ana',
    tags: [],
    created_at: '2026-10-01T12:00:00Z',
    updated_at: '2026-10-01T12:00:00Z',
    ...extra,
  }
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

function renderLista() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <PostsPage />
    </QueryClientProvider>,
  )
}

const JANELA = { name: 'Publicar nas redes' }

// Dá tempo de a janela abrir, se fosse abrir, antes de afirmar que ela não abriu.
async function assentar() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50))
  })
}

describe('Lista de posts: redes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    comoMock(acessosApi.get).mockResolvedValue(acessos(EDITOR))
    comoMock(blogApi.listPosts).mockResolvedValue({ posts: [post('DRAFT')], last_key: '' })
    comoMock(blogApi.publishPost).mockResolvedValue({ message: 'ok' })
    comoMock(redesApi.situacao).mockResolvedValue(CONECTADA)
    comoMock(redesApi.doPost).mockResolvedValue(REDES_DO_POST)
  })

  async function publicarDaLinha() {
    const user = userEvent.setup()
    renderLista()
    await user.click(await screen.findByRole('button', { name: 'Publicar Post' }))
    return user
  }

  it('publicar com rede conectada abre a janela do post depois de publicar', async () => {
    let publicou: () => void = () => {}
    comoMock(blogApi.publishPost).mockReturnValue(new Promise((resolve) => { publicou = () => resolve({ message: 'ok' }) }))
    await publicarDaLinha()

    await waitFor(() => expect(blogApi.publishPost).toHaveBeenCalledWith('post-1'))
    expect(screen.queryByRole('dialog', JANELA)).not.toBeInTheDocument()
    publicou()

    expect(await screen.findByRole('dialog', JANELA)).toBeInTheDocument()
    await waitFor(() => expect(redesApi.doPost).toHaveBeenCalledWith('post-1'))
  })

  it('sem rede conectada publicar não abre a janela', async () => {
    comoMock(redesApi.situacao).mockResolvedValue({ ...CONECTADA, meta: { conectada: false, caida: false, pagina: '', instagram: '' } })
    await publicarDaLinha()
    await waitFor(() => expect(blogApi.publishPost).toHaveBeenCalledTimes(1))
    await assentar()
    expect(screen.queryByRole('dialog', JANELA)).not.toBeInTheDocument()
  })

  it('redes indisponíveis publicar não abre a janela', async () => {
    comoMock(redesApi.situacao).mockResolvedValue({ disponivel: false, motivo: 'plano' })
    await publicarDaLinha()
    await waitFor(() => expect(blogApi.publishPost).toHaveBeenCalledTimes(1))
    await assentar()
    expect(screen.queryByRole('dialog', JANELA)).not.toBeInTheDocument()
  })

  it('conexão caída publicar não abre a janela', async () => {
    comoMock(redesApi.situacao).mockResolvedValue({ ...CONECTADA, meta: { conectada: true, caida: true, pagina: 'Clínica Vida', instagram: '' } })
    await publicarDaLinha()
    await waitFor(() => expect(blogApi.publishPost).toHaveBeenCalledTimes(1))
    await assentar()
    expect(screen.queryByRole('dialog', JANELA)).not.toBeInTheDocument()
  })

  it('falha ao ler as redes publicar não abre a janela', async () => {
    comoMock(redesApi.situacao).mockRejectedValue(new Error('boom'))
    await publicarDaLinha()
    await waitFor(() => expect(blogApi.publishPost).toHaveBeenCalledTimes(1))
    await assentar()
    expect(screen.queryByRole('dialog', JANELA)).not.toBeInTheDocument()
  })

  it('publicação que falha não abre a janela', async () => {
    comoMock(blogApi.publishPost).mockRejectedValue(new Error('Não foi possível publicar.'))
    await publicarDaLinha()

    expect(await screen.findByText('Não foi possível publicar.')).toBeInTheDocument()
    await assentar()
    expect(screen.queryByRole('dialog', JANELA)).not.toBeInTheDocument()
    expect(redesApi.doPost).not.toHaveBeenCalled()
  })

  it('fechar a janela não navega e a lista continua', async () => {
    const user = await publicarDaLinha()
    await screen.findByRole('dialog', JANELA)
    await user.click(await screen.findByRole('button', { name: 'Agora não' }))

    await waitFor(() => expect(screen.queryByRole('dialog', JANELA)).not.toBeInTheDocument())
    expect(push).not.toHaveBeenCalled()
    expect(screen.getByText('Como cuidar da ansiedade')).toBeInTheDocument()
    expect(redesApi.publicar).not.toHaveBeenCalled()
  })

  // Ações da linha: a lista traz um post publicado, salvo onde o teste diz outra coisa.
  const comUmPostPublicado = () => comoMock(blogApi.listPosts).mockResolvedValue({ posts: [post('PUBLISHED')], last_key: '' })

  it('post publicado com conexão e permissão oferece Publicar nas redes', async () => {
    comUmPostPublicado()
    renderLista()
    expect(await screen.findByRole('button', { name: 'Publicar nas redes' })).toBeInTheDocument()
  })

  it('Publicar nas redes abre a janela do post da linha', async () => {
    const user = userEvent.setup()
    comoMock(blogApi.listPosts).mockResolvedValue({ posts: [post('PUBLISHED'), post('PUBLISHED', { id: 'post-2', title: 'Outro post' })], last_key: '' })
    renderLista()
    const botoes = await screen.findAllByRole('button', { name: 'Publicar nas redes' })
    expect(botoes).toHaveLength(2)
    await user.click(botoes[1])

    expect(await screen.findByRole('dialog', JANELA)).toBeInTheDocument()
    await waitFor(() => expect(redesApi.doPost).toHaveBeenCalledWith('post-2'))
    expect(blogApi.publishPost).not.toHaveBeenCalled()
  })

  it('rascunho não tem Publicar nas redes', async () => {
    comoMock(blogApi.listPosts).mockResolvedValue({ posts: [post('DRAFT')], last_key: '' })
    renderLista()
    await screen.findByRole('button', { name: 'Publicar Post' })
    await waitFor(() => expect(redesApi.situacao).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'Publicar nas redes' })).not.toBeInTheDocument()
  })

  it('sem blog.post.publicar não tem Publicar nas redes', async () => {
    comUmPostPublicado()
    comoMock(acessosApi.get).mockResolvedValue(acessos(SEM_PUBLICAR))
    renderLista()
    await screen.findByText('Como cuidar da ansiedade')
    await waitFor(() => expect(acessosApi.get).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'Publicar nas redes' })).not.toBeInTheDocument()
  })

  it('sem conexão não tem Publicar nas redes', async () => {
    comUmPostPublicado()
    comoMock(redesApi.situacao).mockResolvedValue({ ...CONECTADA, meta: { conectada: false, caida: false, pagina: '', instagram: '' } })
    renderLista()
    await screen.findByRole('button', { name: 'Mudar para Rascunho' })
    await waitFor(() => expect(redesApi.situacao).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'Publicar nas redes' })).not.toBeInTheDocument()
  })

  // As marcas das redes na linha.
  const marca = (rede: string) => screen.queryByLabelText(`Publicado no ${rede}`)

  async function listaComRedes(redes: Post['redes']) {
    comoMock(blogApi.listPosts).mockResolvedValue({ posts: [post('PUBLISHED', { redes })], last_key: '' })
    renderLista()
    await screen.findByText('Como cuidar da ansiedade')
  }

  it('publicado só no Facebook mostra a marca do Facebook', async () => {
    await listaComRedes({ facebook: { publicado_em: '2026-12-09T12:00:00Z' } })
    expect(marca('Facebook')).toBeInTheDocument()
    expect(marca('Instagram')).not.toBeInTheDocument()
  })

  it('publicado só no Instagram mostra a marca do Instagram', async () => {
    await listaComRedes({ instagram: { publicado_em: '2026-12-09T12:00:00Z' } })
    expect(marca('Instagram')).toBeInTheDocument()
    expect(marca('Facebook')).not.toBeInTheDocument()
  })

  it('publicado nos dois mostra as duas marcas', async () => {
    await listaComRedes({ facebook: { publicado_em: '2026-12-09T12:00:00Z' }, instagram: { publicado_em: '2026-12-09T12:00:00Z' } })
    expect(marca('Facebook')).toBeInTheDocument()
    expect(marca('Instagram')).toBeInTheDocument()
  })

  it('sem redes não mostra marca', async () => {
    await listaComRedes(undefined)
    expect(marca('Facebook')).not.toBeInTheDocument()
    expect(marca('Instagram')).not.toBeInTheDocument()
  })
})
