import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'

import NewPostPage from './new/page'
import { acessosApi, blogApi } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'
import { acessos, comQuery, json, semResposta, stubIa, tokenCom } from './editor.ia.helpers'

// loader-da-marca S4 (C42 e C43): as janelas de IA esperam com o UpLoader de 18 px, não com o Loader2.

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ id: 'post-1' }),
  usePathname: () => '/posts/new',
}))

vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...real,
    acessosApi: { get: vi.fn() },
    blogApi: { getPost: vi.fn(), createPost: vi.fn(), updatePost: vi.fn(), publishPost: vi.fn() },
  }
})

const TEMA = 'Dicas para dormir melhor'
const TRECHO = 'o trecho que será reescrito'
const TEXTO = `AAA ${TRECHO} BBB`

const texto = () => document.getElementById('content-textarea') as HTMLTextAreaElement

function expectEscrevendoComUpLoader() {
  const aviso = screen.getByText('A IA está escrevendo…')
  expect(aviso.closest('[role="status"]')?.querySelector('svg.up-loader[width="18"]')).not.toBeNull()
  expect(document.querySelector('.animate-spin')).toBeNull()
}

describe('Janelas de IA espera', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: tokenCom('sub-ana'), activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(['blog.post.ver', 'blog.post.criar']))
    vi.mocked(blogApi.createPost).mockResolvedValue({} as never)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('Escrever com IA mostra o UpLoader de 18 px e mantém o texto', async () => {
    const ia = stubIa({ situacao: json(200, { disponivel: true }), rascunho: semResposta })
    comQuery(<NewPostPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Escrever com IA' }))
    fireEvent.change(screen.getByLabelText('Sobre o que é o post?'), { target: { value: TEMA } })
    fireEvent.click(screen.getByRole('button', { name: 'Escrever' }))
    await waitFor(() => expect(ia.de('/admin/blog/ia/rascunho', 'POST')).toHaveLength(1))

    expectEscrevendoComUpLoader()
  })

  it('Reescrever com IA mostra o UpLoader de 18 px e mantém o texto', async () => {
    const ia = stubIa({ situacao: json(200, { disponivel: true }), trecho: semResposta })
    comQuery(<NewPostPage />)
    await screen.findByRole('button', { name: 'Reescrever com IA' })
    fireEvent.change(texto(), { target: { value: TEXTO } })
    texto().focus()
    texto().setSelectionRange(4, 4 + TRECHO.length)
    fireEvent.mouseUp(texto())
    fireEvent.click(await screen.findByRole('button', { name: 'Reescrever com IA' }))
    fireEvent.click(screen.getByRole('button', { name: 'Encurtar' }))
    await waitFor(() => expect(ia.de('/admin/blog/ia/trecho', 'POST')).toHaveLength(1))

    expectEscrevendoComUpLoader()
  })
})
