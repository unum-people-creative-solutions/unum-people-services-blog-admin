import { beforeEach, describe, expect, it, vi } from 'vitest'
import { redesApi } from './api'
import { useAuthStore } from '@/store/useAuthStore'

// plano blog-redes: as seis rotas que o painel consome.

const mockFetch = vi.fn()

function chamada() {
  const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit]
  return { caminho: url.replace(/^https?:\/\/[^/]+/, ''), metodo: init.method ?? 'GET', corpo: init.body ? JSON.parse(init.body as string) : undefined }
}

describe('redesApi', () => {
  beforeEach(() => {
    mockFetch.mockReset()
    mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) })
    vi.stubGlobal('fetch', mockFetch)
    useAuthStore.setState({ token: 't', activeTenantId: 'tenant-1' })
  })

  it('GET /admin/blog/redes', async () => {
    await redesApi.situacao()
    expect(chamada()).toEqual({ caminho: '/admin/blog/redes', metodo: 'GET', corpo: undefined })
  })

  it('POST /admin/blog/redes/meta/conectar com code e redirect_uri', async () => {
    await redesApi.conectar('codigo-1', 'https://x.test/configuracoes/redes/callback')
    expect(chamada()).toEqual({
      caminho: '/admin/blog/redes/meta/conectar',
      metodo: 'POST',
      corpo: { code: 'codigo-1', redirect_uri: 'https://x.test/configuracoes/redes/callback' },
    })
  })

  it('PUT /admin/blog/redes/meta/pagina com page_id', async () => {
    await redesApi.escolherPagina('pg-9')
    expect(chamada()).toEqual({ caminho: '/admin/blog/redes/meta/pagina', metodo: 'PUT', corpo: { page_id: 'pg-9' } })
  })

  it('DELETE /admin/blog/redes/meta', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 204, json: async () => ({}) })
    await redesApi.desconectar()
    expect(chamada()).toEqual({ caminho: '/admin/blog/redes/meta', metodo: 'DELETE', corpo: undefined })
  })

  it('GET /admin/blog/posts/{id}/redes', async () => {
    await redesApi.doPost('post-7')
    expect(chamada()).toEqual({ caminho: '/admin/blog/posts/post-7/redes', metodo: 'GET', corpo: undefined })
  })

  it('POST /admin/blog/posts/{id}/redes com chave, facebook e instagram', async () => {
    await redesApi.publicar('post-7', { chave: 'k-1', facebook: { legenda: 'Oi' }, instagram: null })
    expect(chamada()).toEqual({
      caminho: '/admin/blog/posts/post-7/redes',
      metodo: 'POST',
      corpo: { chave: 'k-1', facebook: { legenda: 'Oi' }, instagram: null },
    })
  })
})
