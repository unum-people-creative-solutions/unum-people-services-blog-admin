import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import PostsPage from './page'
import { acessosApi, blogApi, redesApi, type MeusAcessos, type Post } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'
import { clearSessionImageUrls, registerRefusedImageUrl } from '@/lib/sessionImageUrls'
import { comoMock } from '@/test/mocks'

// imagem-recusada-com-aviso S2: a lista não publica post com a capa recusada. blogApi.publishPost e
// fetchWithAuth são os reais; só o fetch (a fronteira HTTP) é trocado.

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/posts',
}))

vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...real,
    acessosApi: { get: vi.fn() },
    blogApi: { ...real.blogApi, listPosts: vi.fn() },
    redesApi: { situacao: vi.fn(), doPost: vi.fn(), publicar: vi.fn() },
  }
})

vi.mock('@/components/TenantSwitcher', () => ({ default: () => <div>Empresa</div> }))
vi.mock('@/lib/pkce', () => ({ logoutFromHostedUI: vi.fn() }))

const FRASE_DA_CAPA = 'A capa deste post não pôde ser usada. Troque a capa antes de publicar.'
const CAPA = 'https://cdn.example/optimized/conta-1/m-1.webp'

const EDITOR = ['blog.post.ver', 'blog.post.criar', 'blog.post.editar_proprio', 'blog.post.editar_qualquer', 'blog.post.publicar', 'blog.post.excluir']
const acessos: MeusAcessos = {
  tenant_id: 'tenant-1',
  operador: false,
  ferramentas: [
    { id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p-x', nome: 'Papel', sistema: false, implicito: false }, permissoes: EDITOR },
  ],
}

const post: Post = {
  id: 'a',
  title: 'Post a',
  slug: 'post-a',
  excerpt: 'Resumo',
  cover_image_url: CAPA,
  status: 'DRAFT',
  author_id: 'sub-ana',
  tags: [],
  created_at: '2026-10-01T12:00:00Z',
  updated_at: '2026-10-01T12:00:00Z',
}

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })

const fetchMock = vi.fn()
const publicacoes = () => fetchMock.mock.calls.filter(([url]) => /\/admin\/blog\/posts\/a\/publish$/.test(String(url)))

function renderLista() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <PostsPage />
    </QueryClientProvider>,
  )
}

async function publicar() {
  renderLista()
  await screen.findByText('Post a')
  const linha = screen.getByText('Post a').closest('tr') as HTMLElement
  await userEvent.click(within(linha).getByRole('button', { name: 'Publicar Post' }))
}

describe('Lista de posts - capa recusada', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    clearSessionImageUrls()
    useAuthStore.setState({ token: 'tok', activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    comoMock(acessosApi.get).mockResolvedValue(acessos)
    comoMock(blogApi.listPosts).mockResolvedValue({ posts: [post], last_key: '' })
    comoMock(redesApi.situacao).mockResolvedValue({ disponivel: false, motivo: 'plano' })
  })

  afterEach(() => {
    clearSessionImageUrls()
    vi.unstubAllGlobals()
  })

  it('publicar com capa recusada ou em erro nao chama a API', async () => {
    registerRefusedImageUrl(CAPA)
    await publicar()

    expect(await screen.findByText(FRASE_DA_CAPA)).toBeInTheDocument()
    expect(publicacoes()).toHaveLength(0)
  })

  it('409 capa_recusada ao publicar mostra a frase', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json(409, { error: 'capa_recusada' })))
    await publicar()

    expect(await screen.findByText(FRASE_DA_CAPA)).toBeInTheDocument()
    await waitFor(() => expect(publicacoes()).toHaveLength(1))
    expect(screen.queryByText(/capa_recusada/)).not.toBeInTheDocument()
  })
})
