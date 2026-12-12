import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import NewPostPage from './page'
import { acessosApi, configApi, type MeusAcessos } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'

// imagem-recusada-com-aviso S2: criar post com a capa recusada mostra a frase na área de erro.
// blogApi.createPost e fetchWithAuth são os reais; só o fetch (a fronteira HTTP) é trocado.

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/posts/new',
}))

vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...real, acessosApi: { get: vi.fn() }, configApi: { get: vi.fn() } }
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

const fetchMock = vi.fn()

describe('Novo post - capa recusada', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    useAuthStore.setState({ token: 'tok', activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true })
    vi.mocked(acessosApi.get).mockResolvedValue(editor)
    vi.mocked(configApi.get).mockResolvedValue({ comentarios_modo: 'publicar', comentarios_novos: 0 })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('409 capa_recusada ao criar mostra a frase', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: 'capa_recusada' }), { status: 409, headers: { 'Content-Type': 'application/json' } }),
      ),
    )
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={client}>
        <NewPostPage />
      </QueryClientProvider>,
    )
    await user.type(await screen.findByLabelText('Título do Post'), 'Como cuidar da ansiedade')
    await user.type(screen.getByLabelText('Resumo (Excerpt)'), 'Um resumo com mais de dez caracteres.')
    await user.type(document.getElementById('content-textarea') as HTMLTextAreaElement, 'Conteúdo do post com mais de vinte caracteres.')
    await user.click(screen.getByRole('button', { name: /^Salvar e Publicar$/i }))

    const erro = await screen.findByText(/Erro ao criar post:/)
    expect(erro.textContent).toContain('A capa deste post não pôde ser usada. Troque a capa antes de publicar.')
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(screen.queryByText(/capa_recusada/)).not.toBeInTheDocument()
  })
})
