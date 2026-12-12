import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import EditPostPage from './page'
import { acessosApi, blogApi, configApi, type MeusAcessos, type Post } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'

// imagem-recusada-com-aviso S2: editar post com a capa recusada mostra a frase na área de erro.
// updatePost, publishPost e fetchWithAuth são os reais; só o fetch (a fronteira HTTP) é trocado.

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
    blogApi: { ...real.blogApi, getPost: vi.fn() },
  }
})

const FRASE_DA_CAPA = 'A capa deste post não pôde ser usada. Troque a capa antes de publicar.'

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

const rascunho: Post = {
  id: 'post-1',
  title: 'Como cuidar da ansiedade',
  slug: 'como-cuidar-da-ansiedade',
  excerpt: 'Um resumo com mais de dez caracteres.',
  content_md: 'Conteúdo do post com mais de vinte caracteres.',
  status: 'DRAFT',
  author_id: 'sub-ana',
  tags: [],
  created_at: '2026-10-01T12:00:00Z',
  updated_at: '2026-10-01T12:00:00Z',
}

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })

const fetchMock = vi.fn()
let rotas: { put: () => Response; publish: () => Response }

function renderEdicao() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <EditPostPage />
    </QueryClientProvider>,
  )
}

const salvarEPublicar = async () => {
  const user = userEvent.setup()
  renderEdicao()
  await user.click(await screen.findByRole('button', { name: /Salvar e Publicar/i }))
}

describe('Editar post - capa recusada', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    fetchMock.mockReset()
    rotas = { put: () => json(200, rascunho), publish: () => json(200, { message: 'ok' }) }
    fetchMock.mockImplementation((url: unknown, init: RequestInit = {}) => {
      const alvo = String(url)
      if (init.method === 'PUT' && /\/admin\/blog\/posts\/post-1$/.test(alvo)) return Promise.resolve(rotas.put())
      if (init.method === 'POST' && /\/admin\/blog\/posts\/post-1\/publish$/.test(alvo)) return Promise.resolve(rotas.publish())
      return Promise.reject(new Error(`fetch inesperado: ${alvo}`))
    })
    vi.stubGlobal('fetch', fetchMock)
    useAuthStore.setState({ token: 'tok', activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true })
    vi.mocked(acessosApi.get).mockResolvedValue(editor)
    vi.mocked(configApi.get).mockResolvedValue({ comentarios_modo: 'publicar', comentarios_novos: 0 })
    vi.mocked(blogApi.getPost).mockResolvedValue(rascunho)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const chamadas = (rota: RegExp) => fetchMock.mock.calls.filter(([url]) => rota.test(String(url)))

  it('409 capa_recusada ao editar mostra a frase', async () => {
    rotas.put = () => json(409, { error: 'capa_recusada' })
    await salvarEPublicar()

    const erro = await screen.findByText(/Erro ao atualizar post:/)
    expect(erro.textContent).toContain(FRASE_DA_CAPA)
    expect(chamadas(/\/publish$/)).toHaveLength(0)
    expect(screen.queryByText(/capa_recusada/)).not.toBeInTheDocument()
  })

  it('409 capa_recusada ao publicar troca a frase de salvou mas nao publicou', async () => {
    rotas.publish = () => json(409, { error: 'capa_recusada' })
    await salvarEPublicar()

    const erro = await screen.findByText(/Erro ao atualizar post:/)
    expect(erro.textContent).toContain(FRASE_DA_CAPA)
    expect(screen.queryByText(/As alterações foram salvas, mas o post não foi publicado\./)).not.toBeInTheDocument()
  })

  it('outra falha ao publicar mantem a frase de salvou mas nao publicou', async () => {
    rotas.publish = () => json(500, { error: 'falhou' })
    await salvarEPublicar()

    expect(await screen.findByText('As alterações foram salvas, mas o post não foi publicado. falhou')).toBeInTheDocument()
    await waitFor(() => expect(chamadas(/\/publish$/)).toHaveLength(1))
  })
})
