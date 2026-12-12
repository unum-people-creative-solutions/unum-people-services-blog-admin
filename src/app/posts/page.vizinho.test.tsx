import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import PostsPage from './page'
import { acessosApi, blogApi, redesApi, type MeusAcessos, type Post } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'
import { clearSessionImageUrls, registerSessionImageUrl } from '@/lib/sessionImageUrls'
import { comoMock } from '@/test/mocks'

// loader-da-marca-ajustes S2 (C3 a C8, C12 a C17): só o botão acionado mostra a espera; o vizinho do mesmo post fica desligado.

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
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

const EDITOR = ['blog.post.ver', 'blog.post.criar', 'blog.post.editar_proprio', 'blog.post.editar_qualquer', 'blog.post.publicar', 'blog.post.excluir']

const acessos: MeusAcessos = {
  tenant_id: 'tenant-1',
  operador: false,
  ferramentas: [
    { id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p-x', nome: 'Papel', sistema: false, implicito: false }, permissoes: EDITOR },
  ],
}

function post(id: string, status: Post['status']): Post {
  return {
    id,
    title: `Post ${id}`,
    slug: `post-${id}`,
    excerpt: 'Resumo',
    status,
    author_id: 'sub-ana',
    tags: [],
    created_at: '2026-10-01T12:00:00Z',
    updated_at: '2026-10-01T12:00:00Z',
  }
}

function renderLista() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <PostsPage />
    </QueryClientProvider>,
  )
}

function esperando() {
  let fim: () => void = () => {}
  let falha: () => void = () => {}
  const promessa = new Promise<{ message: string }>((resolve, reject) => {
    fim = () => resolve({ message: 'ok' })
    falha = () => reject(new Error('falhou'))
  })
  return { promessa, fim, falha }
}

const linhaDe = (id: string) => screen.getByText(`Post ${id}`).closest('tr') as HTMLElement
const loader18 = (onde: HTMLElement) => onde.querySelector('svg.up-loader[width="18"]')
const botaoDe = (id: string, nome: string) => within(linhaDe(id)).getByRole('button', { name: nome })

function emEspera(botao: HTMLElement) {
  expect(botao).toBeDisabled()
  expect(botao).toHaveAttribute('aria-busy', 'true')
  expect(loader18(botao)).not.toBeNull()
  expect(botao.querySelector('svg:not(.up-loader)')).toBeNull()
}

/** Desligado pela ação do vizinho: ícone de sempre, sem loader e sem aria-busy. */
function desligadoComIconeDeSempre(botao: HTMLElement, icone: string) {
  expect(botao).toBeDisabled()
  expect(botao).not.toHaveAttribute('aria-busy')
  expect(loader18(botao)).toBeNull()
  expect(botao.querySelector(`svg.lucide-${icone}`)).not.toBeNull()
}

function livre(botao: HTMLElement, icone: string) {
  expect(botao).toBeEnabled()
  expect(botao).not.toHaveAttribute('aria-busy')
  expect(loader18(botao)).toBeNull()
  expect(botao.querySelector(`svg.lucide-${icone}`)).not.toBeNull()
}

function outrosPostsComoSempre(ids: string[]) {
  for (const id of ids) {
    for (const botao of within(linhaDe(id)).getAllByRole('button')) {
      expect(botao).toBeEnabled()
      expect(botao).not.toHaveAttribute('aria-busy')
      expect(loader18(botao)).toBeNull()
      expect(botao.querySelector('svg')).not.toBeNull()
    }
  }
}

async function confirmarExclusao(id: string) {
  await userEvent.click(botaoDe(id, 'Excluir Post'))
  const confirmacao = screen.getByRole('heading', { name: 'Excluir Post' }).closest('div.space-y-4') as HTMLElement
  await userEvent.click(within(confirmacao).getByRole('button', { name: 'Excluir' }))
}

describe('Lista de posts, botão vizinho', () => {
  afterEach(() => {
    clearSessionImageUrls()
    vi.unstubAllGlobals()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    comoMock(acessosApi.get).mockResolvedValue(acessos)
    comoMock(blogApi.listPosts).mockResolvedValue({ posts: [post('a', 'DRAFT'), post('b', 'DRAFT'), post('c', 'PUBLISHED')], last_key: '' })
    comoMock(redesApi.situacao).mockResolvedValue({ disponivel: false, motivo: 'plano' })
  })

  it('publicar: o Excluir Post do mesmo post fica desligado, com o ícone de sempre e sem aria-busy', async () => {
    const { promessa, fim } = esperando()
    comoMock(blogApi.publishPost).mockReturnValue(promessa)
    renderLista()
    await screen.findByText('Post a')
    await userEvent.click(botaoDe('a', 'Publicar Post'))
    await waitFor(() => expect(blogApi.publishPost).toHaveBeenCalledWith('a'))

    await waitFor(() => emEspera(botaoDe('a', 'Publicar Post')))
    desligadoComIconeDeSempre(botaoDe('a', 'Excluir Post'), 'trash2')
    fim()
    await waitFor(() => livre(botaoDe('a', 'Publicar Post'), 'upload'))
    livre(botaoDe('a', 'Excluir Post'), 'trash2')
  })

  it('despublicar: o Excluir Post do mesmo post fica desligado, com o ícone de sempre e sem aria-busy', async () => {
    const { promessa, fim } = esperando()
    comoMock(blogApi.unpublishPost).mockReturnValue(promessa)
    renderLista()
    await screen.findByText('Post c')
    await userEvent.click(botaoDe('c', 'Mudar para Rascunho'))
    await waitFor(() => expect(blogApi.unpublishPost).toHaveBeenCalledWith('c'))

    await waitFor(() => emEspera(botaoDe('c', 'Mudar para Rascunho')))
    desligadoComIconeDeSempre(botaoDe('c', 'Excluir Post'), 'trash2')
    fim()
    await waitFor(() => livre(botaoDe('c', 'Mudar para Rascunho'), 'eye-off'))
    livre(botaoDe('c', 'Excluir Post'), 'trash2')
  })

  it('publicar com a capa em preparo: o Excluir Post do mesmo post fica desligado, com o ícone de sempre e sem aria-busy', async () => {
    const CAPA = 'https://cdn.example/capa-nova.webp'
    registerSessionImageUrl(CAPA)
    let capaPronta: () => void = () => {}
    const headDaCapa = new Promise<{ status: number }>((resolve) => {
      capaPronta = () => resolve({ status: 200 })
    })
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(headDaCapa))
    comoMock(blogApi.listPosts).mockResolvedValue({
      posts: [{ ...post('a', 'DRAFT'), cover_image_url: CAPA }, post('b', 'DRAFT')],
      last_key: '',
    })
    comoMock(blogApi.publishPost).mockResolvedValue({ message: 'ok' })
    renderLista()
    await screen.findByText('Post a')
    await userEvent.click(botaoDe('a', 'Publicar Post'))

    expect(blogApi.publishPost).not.toHaveBeenCalled()
    emEspera(botaoDe('a', 'Publicar Post'))
    desligadoComIconeDeSempre(botaoDe('a', 'Excluir Post'), 'trash2')
    capaPronta()
    await waitFor(() => expect(blogApi.publishPost).toHaveBeenCalledTimes(1))
  })

  it('excluir: o botão de publicar do mesmo post fica desligado, com o ícone de sempre e sem aria-busy', async () => {
    const { promessa, fim } = esperando()
    comoMock(blogApi.deletePost).mockReturnValue(promessa)
    renderLista()
    await screen.findByText('Post a')
    await confirmarExclusao('a')
    await waitFor(() => expect(blogApi.deletePost).toHaveBeenCalledWith('a'))

    await waitFor(() => emEspera(botaoDe('a', 'Excluir Post')))
    desligadoComIconeDeSempre(botaoDe('a', 'Publicar Post'), 'upload')
    fim()
    await waitFor(() => livre(botaoDe('a', 'Excluir Post'), 'trash2'))
    livre(botaoDe('a', 'Publicar Post'), 'upload')
  })

  it('publicar um post não muda os botões dos outros posts', async () => {
    const { promessa, fim } = esperando()
    comoMock(blogApi.publishPost).mockReturnValue(promessa)
    renderLista()
    await screen.findByText('Post a')
    await userEvent.click(botaoDe('a', 'Publicar Post'))
    await waitFor(() => emEspera(botaoDe('a', 'Publicar Post')))
    outrosPostsComoSempre(['b', 'c'])
    fim()
  })

  it('despublicar um post não muda os botões dos outros posts', async () => {
    const { promessa, fim } = esperando()
    comoMock(blogApi.unpublishPost).mockReturnValue(promessa)
    renderLista()
    await screen.findByText('Post c')
    await userEvent.click(botaoDe('c', 'Mudar para Rascunho'))
    await waitFor(() => emEspera(botaoDe('c', 'Mudar para Rascunho')))
    outrosPostsComoSempre(['a', 'b'])
    fim()
  })

  it('excluir: o segundo clique no Excluir Post em andamento não abre a confirmação nem exclui de novo', async () => {
    const { promessa, fim } = esperando()
    comoMock(blogApi.deletePost).mockReturnValue(promessa)
    renderLista()
    await screen.findByText('Post a')
    await confirmarExclusao('a')
    await waitFor(() => emEspera(botaoDe('a', 'Excluir Post')))
    const confirmacoesAntes = screen.getAllByRole('heading', { name: 'Excluir Post' }).length

    await userEvent.click(botaoDe('a', 'Excluir Post'))
    expect(blogApi.deletePost).toHaveBeenCalledTimes(1)
    expect(screen.getAllByRole('heading', { name: 'Excluir Post' })).toHaveLength(confirmacoesAntes)
    fim()
  })

  it('publicar: clicar no Excluir Post do mesmo post não abre a confirmação nem exclui', async () => {
    const { promessa, fim } = esperando()
    comoMock(blogApi.publishPost).mockReturnValue(promessa)
    renderLista()
    await screen.findByText('Post a')
    await userEvent.click(botaoDe('a', 'Publicar Post'))
    await waitFor(() => emEspera(botaoDe('a', 'Publicar Post')))

    await userEvent.click(botaoDe('a', 'Excluir Post'))
    expect(screen.queryByRole('heading', { name: 'Excluir Post' })).toBeNull()
    expect(blogApi.deletePost).not.toHaveBeenCalled()
    fim()
  })

  it('excluir: clicar no botão de publicar do mesmo post não publica nem despublica', async () => {
    const { promessa, fim } = esperando()
    comoMock(blogApi.deletePost).mockReturnValue(promessa)
    renderLista()
    await screen.findByText('Post a')
    await confirmarExclusao('a')
    await waitFor(() => emEspera(botaoDe('a', 'Excluir Post')))

    await userEvent.click(botaoDe('a', 'Publicar Post'))
    expect(blogApi.publishPost).not.toHaveBeenCalled()
    expect(blogApi.unpublishPost).not.toHaveBeenCalled()
    fim()
  })

  it('publicar que falha devolve os dois botões do post ao normal', async () => {
    const { promessa, falha } = esperando()
    comoMock(blogApi.publishPost).mockReturnValue(promessa)
    renderLista()
    await screen.findByText('Post a')
    await userEvent.click(botaoDe('a', 'Publicar Post'))
    await waitFor(() => emEspera(botaoDe('a', 'Publicar Post')))
    falha()
    await waitFor(() => livre(botaoDe('a', 'Publicar Post'), 'upload'))
    livre(botaoDe('a', 'Excluir Post'), 'trash2')
  })

  it('despublicar que falha devolve os dois botões do post ao normal', async () => {
    const { promessa, falha } = esperando()
    comoMock(blogApi.unpublishPost).mockReturnValue(promessa)
    renderLista()
    await screen.findByText('Post c')
    await userEvent.click(botaoDe('c', 'Mudar para Rascunho'))
    await waitFor(() => emEspera(botaoDe('c', 'Mudar para Rascunho')))
    falha()
    await waitFor(() => livre(botaoDe('c', 'Mudar para Rascunho'), 'eye-off'))
    livre(botaoDe('c', 'Excluir Post'), 'trash2')
  })

  it('excluir que falha devolve os dois botões do post ao normal', async () => {
    const { promessa, falha } = esperando()
    comoMock(blogApi.deletePost).mockReturnValue(promessa)
    renderLista()
    await screen.findByText('Post a')
    await confirmarExclusao('a')
    await waitFor(() => emEspera(botaoDe('a', 'Excluir Post')))
    falha()
    await waitFor(() => livre(botaoDe('a', 'Excluir Post'), 'trash2'))
    livre(botaoDe('a', 'Publicar Post'), 'upload')
  })
})
