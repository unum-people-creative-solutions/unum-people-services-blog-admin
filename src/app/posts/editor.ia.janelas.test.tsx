import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'

import NewPostPage from './new/page'
import { acessosApi, blogApi } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'
import { acessos, comQuery, json, semResposta, stubIa, tokenCom } from './editor.ia.helpers'

// spec: blog-ia-no-post (painel), S1 critério 15 e S2 critério 9 — as duas janelas fecham com Escape,
// e a chamada que estava em andamento é abortada. Sem número de check: guarda o efeito de Escape
// (useFecharComEscape) depois que ele saiu das janelas.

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

const TEMA = 'Dicas para dormir melhor'
const TRECHO = 'o trecho que será reescrito' // 27 caracteres
const TEXTO = `AAA ${TRECHO} BBB`

const texto = () => document.getElementById('content-textarea') as HTMLTextAreaElement

function selecionar(inicio: number, fim: number) {
  const t = texto()
  t.focus()
  t.setSelectionRange(inicio, fim)
  fireEvent.mouseUp(t)
}

describe('janelas do editor com IA: Escape', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: tokenCom('sub-ana'), activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(['blog.post.ver', 'blog.post.criar']))
    vi.mocked(blogApi.createPost).mockResolvedValue({} as never)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('Escrever com IA: Escape fecha a janela e aborta o pedido que estava em andamento', async () => {
    const ia = stubIa({ situacao: json(200, { disponivel: true }), rascunho: semResposta })
    comQuery(<NewPostPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Escrever com IA' }))
    fireEvent.change(screen.getByLabelText('Sobre o que é o post?'), { target: { value: TEMA } })
    fireEvent.click(screen.getByRole('button', { name: 'Escrever' }))
    await waitFor(() => expect(ia.de('/admin/blog/ia/rascunho', 'POST')).toHaveLength(1))

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(ia.de('/admin/blog/ia/rascunho', 'POST')[0].signal?.aborted).toBe(true)
  })

  it('Reescrever com IA: Escape fecha a janela e aborta o pedido que estava em andamento', async () => {
    const ia = stubIa({ situacao: json(200, { disponivel: true }), trecho: semResposta })
    comQuery(<NewPostPage />)
    await screen.findByRole('button', { name: 'Reescrever com IA' })
    fireEvent.change(texto(), { target: { value: TEXTO } })
    selecionar(4, 4 + TRECHO.length)
    fireEvent.click(await screen.findByRole('button', { name: 'Reescrever com IA' }))
    fireEvent.click(screen.getByRole('button', { name: 'Encurtar' }))
    await waitFor(() => expect(ia.de('/admin/blog/ia/trecho', 'POST')).toHaveLength(1))

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(ia.de('/admin/blog/ia/trecho', 'POST')[0].signal?.aborted).toBe(true)
    expect(texto().value).toBe(TEXTO)
  })
})
