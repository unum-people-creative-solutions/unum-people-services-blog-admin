import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import ConfiguracoesPage from './page'
import type { MeusAcessos } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'

// spec: blog-gratuito BGR-30, BGR-31 (limites do plano gratuito). Só o fetch é trocado.

vi.mock('next/navigation', () => ({ usePathname: () => '/configuracoes' }))
vi.mock('@/lib/pkce', () => ({ logoutFromHostedUI: vi.fn(), redirectToHostedUI: vi.fn() }))
vi.mock('@/components/TenantSwitcher', () => ({ default: () => <div>Empresa</div> }))

const ENDERECO = 'meu-blog.unumblog.app'
const MSG_COTA = 'Seu blog chegou aos 500 MB de imagens do plano gratuito.'
const MSG_PLANO = 'Aprovar antes de publicar faz parte dos planos pagos.'

const acessos: MeusAcessos = {
  tenant_id: 'tenant-1',
  operador: false,
  ferramentas: [
    { id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p', nome: 'P', sistema: false, implicito: false }, permissoes: ['blog.post.ver', 'blog.config.gerir'] },
  ],
}

type Corpo = Record<string, unknown>

function configBase(sobrescreve: Record<string, unknown> = {}) {
  return {
    comentarios_modo: 'desligados',
    comentarios_novos: 0,
    endereco: ENDERECO,
    gratuito: true,
    imagens_usadas_bytes: 0,
    titulo: 'Meu Blog',
    descricao: '',
    logo_url: '',
    contato: null,
    ...sobrescreve,
  }
}

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })

let config: Record<string, unknown>
let respostaDoPut: (corpo: Corpo) => Response
let respostaDoUploadUrl: () => Response
const fetchMock = vi.fn()

const caminho = (url: unknown) => String(url).replace(/^https?:\/\/localhost:3000/, '')

function chamadasA(alvo: string, metodo: string) {
  return fetchMock.mock.calls.filter(([url, init]) => caminho(url) === alvo && init?.method === metodo)
}
const putsDaConfig = () => chamadasA('/admin/blog/config', 'PUT').map(([, init]) => JSON.parse(init.body as string) as Corpo)

async function abrir(sobrescreve: Record<string, unknown> = {}) {
  config = configBase(sobrescreve)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ConfiguracoesPage />
    </QueryClientProvider>,
  )
  await screen.findByRole('heading', { name: 'Comentários' })
}

const radio = (nome: string) => screen.getByRole('radio', { name: nome })
const salvarComentarios = () =>
  userEvent.click(within(screen.getByRole('heading', { name: 'Comentários' }).closest('form') as HTMLElement).getByRole('button', { name: 'Salvar' }))

describe('Configurações: limites do plano gratuito', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    respostaDoPut = (corpo) => json(200, { ...config, ...corpo })
    respostaDoUploadUrl = () => json(200, { upload_url: 'https://s3.example/up', public_url: 'https://cdn.example/l.png' })
    fetchMock.mockImplementation(async (url: unknown, init: RequestInit = {}) => {
      const alvo = caminho(url)
      if (alvo === '/me/acessos') return json(200, acessos)
      if (alvo === '/admin/blog/config' && (init.method ?? 'GET') === 'GET') return json(200, config)
      if (alvo === '/admin/blog/config' && init.method === 'PUT') return respostaDoPut(JSON.parse(init.body as string))
      if (alvo === '/admin/blog/media/upload-url') return respostaDoUploadUrl()
      if (alvo === 'https://s3.example/up') return new Response(null, { status: 200 })
      return json(404, { error: 'nao_encontrado' })
    })
    vi.stubGlobal('fetch', fetchMock)
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('mostra o uso de imagens em MB com uma casa', async () => {
    const casos: [number, string][] = [
      [0, 'Imagens: 0,0 MB de 500 MB'],
      [262144000, 'Imagens: 250,0 MB de 500 MB'],
      [1572864, 'Imagens: 1,5 MB de 500 MB'],
      [1000000, 'Imagens: 1,0 MB de 500 MB'],
      [524288000, 'Imagens: 500,0 MB de 500 MB'],
    ]
    for (const [bytes, texto] of casos) {
      await abrir({ imagens_usadas_bytes: bytes })
      expect(screen.getByText(texto)).toBeInTheDocument()
      cleanup()
    }
  })

  it('plano pago não mostra o uso de imagens', async () => {
    await abrir({ gratuito: false, imagens_usadas_bytes: 262144000 })
    expect(screen.queryByText(/Imagens:/)).not.toBeInTheDocument()
  })

  it('logo com a cota cheia mostra a mensagem da cota', async () => {
    respostaDoUploadUrl = () => json(409, { error: 'cota_de_imagens' })
    await abrir()
    await userEvent.upload(screen.getByLabelText('Escolher logo'), new File(['abc'], 'logo.png', { type: 'image/png' }))
    expect(await screen.findByText(MSG_COTA)).toBeInTheDocument()
    expect(screen.queryByText('cota_de_imagens')).not.toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Prévia do logo' })).not.toBeInTheDocument()
    expect(chamadasA('https://s3.example/up', 'PUT')).toHaveLength(0)
  })

  it('gratuito desliga a aprovação com o motivo', async () => {
    await abrir({ comentarios_modo: 'desligados' })
    expect(radio('Só depois da aprovação')).toBeDisabled()
    expect(radio('Só depois da aprovação')).not.toBeChecked()
    expect(screen.getByText(MSG_PLANO)).toBeInTheDocument()
    expect(radio('Desligados')).toBeEnabled()
    expect(radio('Publicar na hora')).toBeEnabled()

    await userEvent.click(radio('Publicar na hora'))
    await salvarComentarios()
    await waitFor(() => expect(putsDaConfig()).toEqual([{ comentarios_modo: 'publicar' }]))
    await userEvent.click(radio('Desligados'))
    await salvarComentarios()
    await waitFor(() => expect(putsDaConfig()).toHaveLength(2))
    expect(putsDaConfig()[1]).toEqual({ comentarios_modo: 'desligados' })
  })

  it('modo_fora_do_plano volta ao modo gravado', async () => {
    await abrir({ comentarios_modo: 'publicar' })
    respostaDoPut = () => json(403, { error: 'modo_fora_do_plano' })
    await userEvent.click(radio('Desligados'))
    await salvarComentarios()
    expect(await screen.findByRole('alert')).toHaveTextContent(MSG_PLANO)
    expect(radio('Publicar na hora')).toBeChecked()
    expect(radio('Desligados')).not.toBeChecked()
  })

  it('plano pago mantém os três modos', async () => {
    await abrir({ gratuito: false })
    expect(radio('Desligados')).toBeEnabled()
    expect(radio('Publicar na hora')).toBeEnabled()
    expect(radio('Só depois da aprovação')).toBeEnabled()
    expect(screen.queryByText(MSG_PLANO)).not.toBeInTheDocument()
  })

  it('salvar comentários não manda a aparência', async () => {
    await abrir()
    const titulo = screen.getByLabelText('Título do blog')
    await userEvent.clear(titulo)
    await userEvent.type(titulo, 'Digitado e não salvo')
    await userEvent.click(radio('Publicar na hora'))
    await salvarComentarios()
    await waitFor(() => expect(putsDaConfig()).toHaveLength(1))
    expect(Object.keys(putsDaConfig()[0])).toEqual(['comentarios_modo'])
    expect(screen.getByLabelText('Título do blog')).toHaveValue('Digitado e não salvo')
  })
})
