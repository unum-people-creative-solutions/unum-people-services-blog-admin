import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { blogApi } from './api'
import { useAuthStore } from '@/store/useAuthStore'

// imagem-recusada-com-aviso S1: o que o painel lê da API da imagem (media_id do presign e a rota de estado).
// Só o fetch (a fronteira HTTP) é trocado; blogApi e fetchWithAuth são os reais.

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })

const fetchMock = vi.fn()

describe('api da imagem recusada', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    useAuthStore.setState({ token: 'tok-1', activeTenantId: 'tenant-1' })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('getUploadURL devolve o media_id do presign junto de url e public_url', async () => {
    fetchMock.mockResolvedValue(
      json(200, {
        upload_url: 'https://s3.example/put',
        public_url: 'https://cdn.example/optimized/conta-1/m-1.webp',
        media_id: 'm-1',
      }),
    )

    const resposta = await blogApi.getUploadURL('capa.png', 'image/png', 1234)

    expect(resposta).toEqual({
      url: 'https://s3.example/put',
      public_url: 'https://cdn.example/optimized/conta-1/m-1.webp',
      media_id: 'm-1',
    })
  })

  it('a consulta do estado chama GET /admin/blog/media/m-1 e devolve status e motivo', async () => {
    fetchMock.mockResolvedValue(json(200, { id: 'm-1', status: 'recusada', motivo: 'size' }))

    const estado = await blogApi.getEstadoDaImagem('m-1')

    expect(estado).toEqual({ status: 'recusada', motivo: 'size' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toMatch(/\/admin\/blog\/media\/m-1$/)
    expect(init.method ?? 'GET').toBe('GET')
    const headers = init.headers as Headers
    expect(headers.get('Authorization')).toBe('Bearer tok-1')
    expect(headers.get('X-Tenant-ID')).toBe('tenant-1')
  })

  // imagem-recusada-com-aviso S2: a API recusa publicar com a capa recusada (409 capa_recusada).
  const FRASE_DA_CAPA = 'A capa deste post não pôde ser usada. Troque a capa antes de publicar.'
  const rotas: Array<[string, () => Promise<unknown>]> = [
    ['createPost', () => blogApi.createPost({ title: 'T' })],
    ['updatePost', () => blogApi.updatePost('p-1', { title: 'T' })],
    ['publishPost', () => blogApi.publishPost('p-1')],
  ]

  it('409 capa_recusada vira a frase ao criar, editar e publicar', async () => {
    for (const [, chamar] of rotas) {
      fetchMock.mockResolvedValueOnce(json(409, { error: 'capa_recusada' }))
      const erro = await chamar().then(
        () => null,
        (e: unknown) => e as { message: string; status: number },
      )
      expect(erro?.message).toBe(FRASE_DA_CAPA)
      expect(erro?.status).toBe(409)
    }
  })

  it('409 com outro erro mantem a mensagem da API', async () => {
    for (const [, chamar] of rotas) {
      fetchMock.mockResolvedValueOnce(json(409, { error: 'slug_em_uso' }))
      const erro = await chamar().then(
        () => null,
        (e: unknown) => e as { message: string; status: number },
      )
      expect(erro?.message).toBe('slug_em_uso')
      expect(erro?.status).toBe(409)
    }
  })
})
