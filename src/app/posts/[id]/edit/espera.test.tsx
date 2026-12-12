import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import EditPostPage from './page'
import { acessosApi, blogApi, type MeusAcessos, type Post } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'

// loader-da-marca S2 (AC 3): quando a API responde, com sucesso ou erro, a camada de espera sai,
// os botões voltam e o erro aparece como sempre.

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

const POST: Post = {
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

/** Uma chamada que fica pendente até o teste decidir a resposta. */
function adiada<T>() {
  let resolve!: (valor: T) => void
  let rejeita!: (erro: unknown) => void
  const promessa = new Promise<T>((res, rej) => {
    resolve = res
    rejeita = rej
  })
  return { promessa, resolve, rejeita }
}

function renderEdicao() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <EditPostPage />
    </QueryClientProvider>,
  )
}

describe('Editar post espera', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: 'tok', activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true })
    vi.mocked(acessosApi.get).mockResolvedValue(editor)
    vi.mocked(blogApi.getPost).mockResolvedValue(POST)
  })

  it('resposta com sucesso tira a camada e devolve os botões', async () => {
    const resposta = adiada<Post>()
    vi.mocked(blogApi.updatePost).mockReturnValue(resposta.promessa)
    const user = userEvent.setup()
    renderEdicao()

    await user.click(await screen.findByRole('button', { name: /^Salvar Post$/ }))
    expect(await screen.findByRole('status')).toHaveTextContent('Salvando o post…')

    resposta.resolve({ ...POST })

    await waitFor(() => expect(push).toHaveBeenCalledWith('/posts'))
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    expect(screen.getByRole('button', { name: /^Salvar Post$/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /^Salvar e Publicar$/ })).toBeEnabled()
  })

  it('resposta com erro tira a camada, devolve os botões e mostra o erro', async () => {
    const resposta = adiada<Post>()
    vi.mocked(blogApi.updatePost).mockReturnValue(resposta.promessa)
    const user = userEvent.setup()
    renderEdicao()

    await user.click(await screen.findByRole('button', { name: /^Salvar Post$/ }))
    expect(await screen.findByRole('status')).toBeInTheDocument()

    resposta.rejeita(new Error('slug "x" is already in use'))

    expect(await screen.findByText(/Erro ao atualizar post: slug "x" is already in use/)).toBeInTheDocument()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('button', { name: /^Salvar Post$/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /^Salvar e Publicar$/ })).toBeEnabled()
    expect(push).not.toHaveBeenCalled()
  })

  it('depois do erro os campos guardam o que foi digitado', async () => {
    vi.mocked(blogApi.updatePost).mockRejectedValue(new Error('slug "x" is already in use'))
    const user = userEvent.setup()
    renderEdicao()

    const titulo = await screen.findByLabelText(/título do post/i)
    const resumo = screen.getByLabelText(/resumo \(excerpt\)/i)
    const texto = screen.getByPlaceholderText(/digite o conteúdo em markdown/i)
    await user.type(titulo, ' revisado')
    await user.type(resumo, ' e ampliado')
    await user.type(texto, ' mais um parágrafo')

    await user.click(screen.getByRole('button', { name: /^Salvar e Publicar$/ }))
    expect(await screen.findByText(/slug "x" is already in use/)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())

    expect(screen.getByLabelText(/título do post/i)).toHaveValue('Como cuidar da ansiedade revisado')
    expect(screen.getByLabelText(/resumo \(excerpt\)/i)).toHaveValue('Um resumo com mais de dez caracteres. e ampliado')
    expect(screen.getByPlaceholderText(/digite o conteúdo em markdown/i)).toHaveValue('Conteúdo do post com mais de vinte caracteres. mais um parágrafo')
  })

  it('carregando mostra o UpLoader de 56 px com rótulo Carregando e mantém o texto', async () => {
    vi.mocked(blogApi.getPost).mockReturnValue(new Promise(() => {}))
    const { container } = renderEdicao()

    expect(await screen.findByText('Carregando dados do post...')).toBeInTheDocument()
    const loader = screen.getByRole('img', { name: 'Carregando' })
    expect(loader).toHaveAttribute('width', '56')
    expect(loader).toHaveClass('up-loader')
    expect(container.querySelector('.animate-spin')).toBeNull()
  })
})
