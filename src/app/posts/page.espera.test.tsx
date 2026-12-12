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

// loader-da-marca S3 (C27 a C31, C51): as ações da lista de posts mostram o UpLoader enquanto esperam.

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

/** Uma chamada que só termina quando o teste manda. */
function esperando() {
  let fim: () => void = () => {}
  const promessa = new Promise<{ message: string }>((resolve) => {
    fim = () => resolve({ message: 'ok' })
  })
  return { promessa, fim }
}

const linhaDe = (id: string) => screen.getByText(`Post ${id}`).closest('tr') as HTMLElement
const loader18 = (onde: HTMLElement) => onde.querySelector('svg.up-loader[width="18"]')

describe('Lista de posts espera', () => {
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

  it('publicar mostra o UpLoader de 18 px no botão do post, desligado e com aria-busy', async () => {
    const { promessa, fim } = esperando()
    comoMock(blogApi.publishPost).mockReturnValue(promessa)
    renderLista()
    await screen.findByText('Post a')
    await userEvent.click(within(linhaDe('a')).getByRole('button', { name: 'Publicar Post' }))

    await waitFor(() => expect(blogApi.publishPost).toHaveBeenCalledWith('a'))
    const botao = within(linhaDe('a')).getByRole('button', { name: 'Publicar Post' })
    await waitFor(() => expect(botao).toHaveAttribute('aria-busy', 'true'))
    expect(botao).toBeDisabled()
    expect(loader18(botao)).not.toBeNull()
    expect(botao.querySelector('svg:not(.up-loader)')).toBeNull()
    fim()
  })

  it('publicar com a capa em preparo mostra o UpLoader, desliga o botão e não agenda um segundo publicar', async () => {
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
    await userEvent.click(within(linhaDe('a')).getByRole('button', { name: 'Publicar Post' }))

    const botao = within(linhaDe('a')).getByRole('button', { name: 'Publicar Post' })
    expect(blogApi.publishPost).not.toHaveBeenCalled()
    expect(botao).toHaveAttribute('aria-busy', 'true')
    expect(botao).toBeDisabled()
    expect(loader18(botao)).not.toBeNull()
    expect(botao.querySelector('svg:not(.up-loader)')).toBeNull()
    await userEvent.click(botao)
    // os outros posts continuam como estão
    expect(within(linhaDe('b')).getByRole('button', { name: 'Publicar Post' })).toBeEnabled()

    capaPronta()
    await waitFor(() => expect(blogApi.publishPost).toHaveBeenCalledTimes(1))
    expect(blogApi.publishPost).toHaveBeenCalledWith('a')
    await waitFor(() => expect(within(linhaDe('a')).getByRole('button', { name: 'Publicar Post' })).toBeEnabled())
    expect(blogApi.publishPost).toHaveBeenCalledTimes(1)
  })

  it('despublicar mostra o UpLoader de 18 px no botão do post, desligado e com aria-busy', async () => {
    const { promessa, fim } = esperando()
    comoMock(blogApi.unpublishPost).mockReturnValue(promessa)
    renderLista()
    await screen.findByText('Post c')
    await userEvent.click(within(linhaDe('c')).getByRole('button', { name: 'Mudar para Rascunho' }))

    await waitFor(() => expect(blogApi.unpublishPost).toHaveBeenCalledWith('c'))
    const botao = within(linhaDe('c')).getByRole('button', { name: 'Mudar para Rascunho' })
    await waitFor(() => expect(botao).toHaveAttribute('aria-busy', 'true'))
    expect(botao).toBeDisabled()
    expect(loader18(botao)).not.toBeNull()
    expect(botao.querySelector('svg:not(.up-loader)')).toBeNull()
    fim()
  })

  /** Duas chamadas pendentes, a do post `idA` e a de qualquer outro, que terminam quando o teste manda. */
  function duasEsperas(mock: unknown, idA: string) {
    const a = esperando()
    const b = esperando()
    comoMock(mock).mockImplementation((id: string) => (id === idA ? a.promessa : b.promessa))
    return { a, b }
  }

  function emEspera(botao: HTMLElement) {
    expect(botao).toBeDisabled()
    expect(botao).toHaveAttribute('aria-busy', 'true')
    expect(loader18(botao)).not.toBeNull()
    expect(botao.querySelector('svg:not(.up-loader)')).toBeNull()
  }

  function livre(botao: HTMLElement) {
    expect(botao).toBeEnabled()
    expect(botao).not.toHaveAttribute('aria-busy')
    expect(loader18(botao)).toBeNull()
    expect(botao.querySelector('svg')).not.toBeNull()
  }

  it('publicar um segundo post não solta o primeiro que ainda publica', async () => {
    const { a, b } = duasEsperas(blogApi.publishPost, 'a')
    renderLista()
    await screen.findByText('Post a')
    await userEvent.click(within(linhaDe('a')).getByRole('button', { name: 'Publicar Post' }))
    await waitFor(() => expect(blogApi.publishPost).toHaveBeenCalledWith('a'))
    await userEvent.click(within(linhaDe('b')).getByRole('button', { name: 'Publicar Post' }))
    await waitFor(() => expect(blogApi.publishPost).toHaveBeenCalledWith('b'))

    const botaoA = within(linhaDe('a')).getByRole('button', { name: 'Publicar Post' })
    const botaoB = within(linhaDe('b')).getByRole('button', { name: 'Publicar Post' })
    await waitFor(() => emEspera(botaoB))
    emEspera(botaoA)
    await userEvent.click(botaoA)
    expect(blogApi.publishPost).toHaveBeenCalledTimes(2)

    a.fim()
    await waitFor(() => livre(within(linhaDe('a')).getByRole('button', { name: 'Publicar Post' })))
    emEspera(within(linhaDe('b')).getByRole('button', { name: 'Publicar Post' }))
    b.fim()
    await waitFor(() => livre(within(linhaDe('b')).getByRole('button', { name: 'Publicar Post' })))
  })

  it('despublicar um segundo post não solta o primeiro que ainda despublica', async () => {
    comoMock(blogApi.listPosts).mockResolvedValue({ posts: [post('c', 'PUBLISHED'), post('d', 'PUBLISHED')], last_key: '' })
    const { a, b } = duasEsperas(blogApi.unpublishPost, 'c')
    renderLista()
    await screen.findByText('Post c')
    await userEvent.click(within(linhaDe('c')).getByRole('button', { name: 'Mudar para Rascunho' }))
    await waitFor(() => expect(blogApi.unpublishPost).toHaveBeenCalledWith('c'))
    await userEvent.click(within(linhaDe('d')).getByRole('button', { name: 'Mudar para Rascunho' }))
    await waitFor(() => expect(blogApi.unpublishPost).toHaveBeenCalledWith('d'))

    const botaoC = within(linhaDe('c')).getByRole('button', { name: 'Mudar para Rascunho' })
    const botaoD = within(linhaDe('d')).getByRole('button', { name: 'Mudar para Rascunho' })
    await waitFor(() => emEspera(botaoD))
    emEspera(botaoC)
    await userEvent.click(botaoC)
    expect(blogApi.unpublishPost).toHaveBeenCalledTimes(2)

    a.fim()
    await waitFor(() => livre(within(linhaDe('c')).getByRole('button', { name: 'Mudar para Rascunho' })))
    emEspera(within(linhaDe('d')).getByRole('button', { name: 'Mudar para Rascunho' }))
    b.fim()
    await waitFor(() => livre(within(linhaDe('d')).getByRole('button', { name: 'Mudar para Rascunho' })))
  })

  async function excluindo() {
    const { promessa, fim } = esperando()
    comoMock(blogApi.deletePost).mockReturnValue(promessa)
    renderLista()
    await screen.findByText('Post a')
    await userEvent.click(within(linhaDe('a')).getByRole('button', { name: 'Excluir Post' }))
    const confirmacao = screen.getByRole('heading', { name: 'Excluir Post' }).closest('div.space-y-4') as HTMLElement
    await userEvent.click(within(confirmacao).getByRole('button', { name: 'Excluir' }))
    await waitFor(() => expect(blogApi.deletePost).toHaveBeenCalledWith('a'))
    return { fim, confirmacao }
  }

  it('excluir mostra o UpLoader de 18 px no botão do post, desligado e com aria-busy', async () => {
    const { fim } = await excluindo()
    const botao = within(linhaDe('a')).getByRole('button', { name: 'Excluir Post' })
    await waitFor(() => expect(botao).toHaveAttribute('aria-busy', 'true'))
    expect(botao).toBeDisabled()
    expect(loader18(botao)).not.toBeNull()
    expect(botao.querySelector('svg:not(.up-loader)')).toBeNull()
    fim()
  })

  it('os controles dos outros posts continuam como estão', async () => {
    const { fim } = await excluindo()
    await waitFor(() => expect(within(linhaDe('a')).getByRole('button', { name: 'Excluir Post' })).toHaveAttribute('aria-busy', 'true'))
    for (const id of ['b', 'c']) {
      const linha = linhaDe(id)
      for (const botao of within(linha).getAllByRole('button')) {
        expect(botao).toBeEnabled()
        expect(botao).not.toHaveAttribute('aria-busy')
        expect(loader18(botao)).toBeNull()
        expect(botao.querySelector('svg')).not.toBeNull()
      }
    }
    fim()
  })

  it('a confirmação mostra o UpLoader de 18 px e Excluindo… enquanto exclui', async () => {
    const { fim, confirmacao } = await excluindo()
    const botao = await within(confirmacao).findByRole('button', { name: 'Excluindo…' })
    expect(loader18(botao)).not.toBeNull()
    expect(within(confirmacao).queryByRole('button', { name: 'Excluir' })).toBeNull()
    fim()
  })

  it('carregando mostra o UpLoader de 56 px e mantém Carregando posts...', async () => {
    comoMock(blogApi.listPosts).mockReturnValue(new Promise(() => {}))
    const { container } = renderLista()

    expect(await screen.findByText('Carregando posts...')).toBeInTheDocument()
    expect(container.querySelector('svg.up-loader[width="56"]')).not.toBeNull()
    expect(container.querySelector('.animate-spin')).toBeNull()
  })
})
