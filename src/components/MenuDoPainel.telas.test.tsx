import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import PostsPage from '@/app/posts/page'
import NewPostPage from '@/app/posts/new/page'
import EditPostPage from '@/app/posts/[id]/edit/page'
import ComentariosPage from '@/app/comentarios/page'
import ConfiguracoesPage from '@/app/configuracoes/page'
import { acessosApi, blogApi, comentariosApi, configApi, iaApi, type MeusAcessos, type Post } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'

// spec: blog-comentarios COM-34 (o mesmo menu nas cinco telas do painel).

const rota = vi.hoisted(() => ({ caminho: '/posts' }))

vi.mock('next/navigation', () => ({
  usePathname: () => rota.caminho,
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ id: 'post-1' }),
}))
vi.mock('@/lib/pkce', () => ({ logoutFromHostedUI: vi.fn() }))
vi.mock('@/components/TenantSwitcher', () => ({ default: () => <div>Empresa</div> }))
vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...real,
    acessosApi: { get: vi.fn() },
    configApi: { get: vi.fn(), put: vi.fn() },
    comentariosApi: { vistos: vi.fn(), listar: vi.fn() },
    iaApi: { situacao: vi.fn() },
    blogApi: { listPosts: vi.fn(), getPost: vi.fn() },
  }
})

const EDITOR = ['blog.post.ver', 'blog.post.criar', 'blog.post.editar_proprio', 'blog.post.editar_qualquer', 'blog.post.publicar', 'blog.post.excluir', 'blog.midia.enviar', 'blog.comentario.moderar', 'blog.config.gerir']

const acessos: MeusAcessos = {
  tenant_id: 'tenant-1',
  operador: false,
  ferramentas: [
    { id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'editor', nome: 'Editor', sistema: true, implicito: false }, permissoes: EDITOR },
  ],
}

const post: Post = {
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

function tokenCom(claims: object) {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.x`
}

const TELAS: [string, React.ComponentType][] = [
  ['/posts', PostsPage],
  ['/posts/new', NewPostPage],
  ['/posts/post-1/edit', EditPostPage],
  ['/comentarios', ComentariosPage],
  ['/configuracoes', ConfiguracoesPage],
]

describe('Menu nas telas do painel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: tokenCom({ sub: 'sub-ana', name: 'Ana Souza', email: 'ana@test.com' }), activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    vi.mocked(acessosApi.get).mockResolvedValue(acessos)
    vi.mocked(configApi.get).mockResolvedValue({ comentarios_modo: 'aprovar', comentarios_novos: 0 })
    vi.mocked(comentariosApi.vistos).mockResolvedValue({ comentarios_novos: 0 })
    vi.mocked(comentariosApi.listar).mockResolvedValue({ itens: [], cursor: null })
    vi.mocked(iaApi.situacao).mockResolvedValue({ disponivel: false })
    vi.mocked(blogApi.listPosts).mockResolvedValue({ posts: [], last_key: '' })
    vi.mocked(blogApi.getPost).mockResolvedValue(post)
  })

  it('as cinco telas mostram o mesmo menu', async () => {
    for (const [caminho, Tela] of TELAS) {
      rota.caminho = caminho
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      const { unmount } = render(
        <QueryClientProvider client={client}>
          <Tela />
        </QueryClientProvider>,
      )
      const menu = await screen.findByRole('group', { name: 'Menu do painel' })
      const dentro = (nome: string | RegExp, papel: 'link' | 'button' = 'link') =>
        within(menu).findByRole(papel, { name: nome })
      expect(await dentro('Posts')).toBeInTheDocument()
      expect(await dentro('Comentários')).toHaveAttribute('href', '/comentarios')
      expect(await dentro('Configurações')).toHaveAttribute('href', '/configuracoes')
      expect(await dentro(/Novo post/i)).toHaveAttribute('href', '/posts/new')
      expect(await within(menu).findByText('Ana Souza')).toBeInTheDocument()
      expect(await dentro('Sair', 'button')).toBeInTheDocument()
      unmount()
    }
  })
})
