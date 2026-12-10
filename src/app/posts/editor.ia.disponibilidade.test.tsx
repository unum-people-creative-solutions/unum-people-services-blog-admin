import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'

import NewPostPage from './new/page'
import EditPostPage from './[id]/edit/page'
import { acessosApi, blogApi } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'
import { acessos, comQuery, json, stubIa, tokenCom, umPost } from './editor.ia.helpers'

// spec: blog-ia-no-post (painel), S1 critérios 1 a 3 — quando "Escrever com IA" aparece.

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
    blogApi: { getPost: vi.fn(), createPost: vi.fn(), updatePost: vi.fn(), publishPost: vi.fn() },
  }
})

const NOVO = ['blog.post.ver', 'blog.post.criar']
const REDATOR = ['blog.post.ver', 'blog.post.editar_proprio']

const escrever = () => screen.queryByRole('button', { name: 'Escrever com IA' })

async function esperarFormulario() {
  await screen.findByRole('button', { name: /Salvar Post/i })
}

describe('Editor: quando "Escrever com IA" aparece', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: tokenCom('sub-ana'), activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    vi.mocked(blogApi.getPost).mockResolvedValue(umPost())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('C1: em Novo post, com disponivel true e blog.post.criar, o botão aparece ligado e o fetch foi um GET em /admin/blog/ia', async () => {
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(NOVO))
    const ia = stubIa({ situacao: json(200, { disponivel: true }) })
    comQuery(<NewPostPage />)

    const botao = await screen.findByRole('button', { name: 'Escrever com IA' })
    expect(botao).toBeEnabled()
    expect(ia.de('/admin/blog/ia', 'GET')).toHaveLength(1)
    expect(ia.chamadas.filter((c) => c.metodo !== 'GET')).toHaveLength(0)
  })

  it('C2: em Novo post, com disponivel true e sem blog.post.criar, o botão não aparece', async () => {
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(['blog.post.ver', 'blog.post.editar_proprio']))
    const ia = stubIa({ situacao: json(200, { disponivel: true }) })
    comQuery(<NewPostPage />)

    await esperarFormulario()
    await waitFor(() => expect(ia.de('/admin/blog/ia', 'GET').length).toBeGreaterThan(0))
    await new Promise((r) => setTimeout(r, 0))
    expect(escrever()).not.toBeInTheDocument()
  })

  it('C6: com disponivel false e motivo flag nenhum controle de IA aparece', async () => {
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(NOVO))
    const ia = stubIa({ situacao: json(200, { disponivel: false, motivo: 'flag' }) })
    comQuery(<NewPostPage />)

    await esperarFormulario()
    await waitFor(() => expect(ia.de('/admin/blog/ia', 'GET')).toHaveLength(1))
    await new Promise((r) => setTimeout(r, 0))
    expect(escrever()).not.toBeInTheDocument()
    expect(screen.queryByText(/com IA/)).not.toBeInTheDocument()
  })

  for (const [falha, rota] of [
    ['o fetch rejeita', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['responde 500', () => json(500, { error: 'erro' })],
  ] as const) {
    it(`C7: com GET /admin/blog/ia falhando (${falha}) nenhum controle de IA aparece e Salvar Post continua na tela`, async () => {
      vi.mocked(acessosApi.get).mockResolvedValue(acessos(NOVO))
      const ia = stubIa({ situacao: rota as () => Promise<Response> | Response })
      comQuery(<NewPostPage />)

      await esperarFormulario()
      await waitFor(() => expect(ia.de('/admin/blog/ia', 'GET')).toHaveLength(1))
      await new Promise((r) => setTimeout(r, 0))
      expect(escrever()).not.toBeInTheDocument()
      expect(screen.queryByText(/com IA/)).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Salvar Post/i })).toBeInTheDocument()
    })
  }

  it('C8: com disponivel false e motivo plano o botão aparece desligado, com o texto e o link dos planos, e clicar não abre a janela nem chama POST', async () => {
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(NOVO))
    const ia = stubIa({ situacao: json(200, { disponivel: false, motivo: 'plano' }) })
    comQuery(<NewPostPage />)

    const botao = await screen.findByRole('button', { name: 'Escrever com IA' })
    expect(botao).toBeDisabled()
    expect(screen.getByText('Escrever com IA faz parte dos planos pagos.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Conhecer os planos' })).toHaveAttribute('href', 'https://unumpeople.app/blog#plano')

    await userEvent.setup().click(botao)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(ia.chamadas.filter((c) => c.metodo === 'POST')).toHaveLength(0)
  })

  // Critério 1 em "Editar post" (a parte de "Escrever com IA"; "Reescrever com IA" é da fatia S2).
  it('S1-AC1: em Editar post do próprio autor aparece "Escrever com IA"', async () => {
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(REDATOR))
    stubIa({ situacao: json(200, { disponivel: true }) })
    comQuery(<EditPostPage />)

    expect(await screen.findByRole('button', { name: 'Escrever com IA' })).toBeEnabled()
  })

  it('S1-AC1: o Redator abrindo o post de outro autor não vê "Escrever com IA"', async () => {
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(REDATOR))
    vi.mocked(blogApi.getPost).mockResolvedValue(umPost({ author_id: 'sub-bia' }))
    const ia = stubIa({ situacao: json(200, { disponivel: true }) })
    comQuery(<EditPostPage />)

    await esperarFormulario()
    await waitFor(() => expect(ia.de('/admin/blog/ia', 'GET')).toHaveLength(1))
    await new Promise((r) => setTimeout(r, 0))
    expect(escrever()).not.toBeInTheDocument()
  })

  it('S1-AC1: quem tem blog.post.editar_qualquer vê "Escrever com IA" no post de outro autor', async () => {
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(['blog.post.ver', 'blog.post.editar_qualquer']))
    vi.mocked(blogApi.getPost).mockResolvedValue(umPost({ author_id: 'sub-bia' }))
    stubIa({ situacao: json(200, { disponivel: true }) })
    comQuery(<EditPostPage />)

    expect(await screen.findByRole('button', { name: 'Escrever com IA' })).toBeEnabled()
  })
})
