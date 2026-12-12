import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import ConfiguracoesPage from './page'
import type { MeusAcessos } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'

// loader-da-marca S3 (C32 e C33): "Salvar aparência" e "Escolher logo" mostram o UpLoader enquanto esperam.
// Só o fetch (a fronteira HTTP) é trocado, como em page.aparencia.test.tsx.

vi.mock('next/navigation', () => ({ usePathname: () => '/configuracoes' }))
vi.mock('@/lib/pkce', () => ({ logoutFromHostedUI: vi.fn(), redirectToHostedUI: vi.fn() }))
vi.mock('@/components/TenantSwitcher', () => ({ default: () => <div>Empresa</div> }))

const URL_DO_ENVIO = 'https://s3.example/up/logo.png'

const acessos: MeusAcessos = {
  tenant_id: 'tenant-1',
  operador: false,
  ferramentas: [
    { id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p', nome: 'P', sistema: false, implicito: false }, permissoes: ['blog.post.ver', 'blog.config.gerir'] },
  ],
}

const config = {
  comentarios_modo: 'desligados',
  comentarios_novos: 0,
  endereco: 'meu-blog.unumblog.app',
  gratuito: true,
  imagens_usadas_bytes: 0,
  titulo: 'Meu Blog',
  descricao: 'Receitas simples',
  logo_url: 'https://cdn.example/logo.png',
  contato: null,
}

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })
const caminho = (url: unknown) => String(url).replace(/^https?:\/\/localhost:3000/, '')

// O PUT da configuração e o envio do logo ficam esperando até o teste soltar.
let soltarPut: () => void
let soltarEnvio: () => void
const fetchMock = vi.fn()

function renderTela() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ConfiguracoesPage />
    </QueryClientProvider>,
  )
  return client
}

describe('Configurações espera', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    fetchMock.mockImplementation(async (url: unknown, init: RequestInit = {}) => {
      const alvo = caminho(url)
      if (alvo === '/me/acessos') return json(200, acessos)
      if (alvo === '/admin/blog/config' && (init.method ?? 'GET') === 'GET') return json(200, config)
      if (alvo === '/admin/blog/config' && init.method === 'PUT') {
        await new Promise<void>((resolve) => { soltarPut = resolve })
        return json(200, config)
      }
      if (alvo === '/admin/blog/media/upload-url') return json(200, { upload_url: URL_DO_ENVIO, public_url: 'https://cdn.example/novo.png' })
      if (alvo === URL_DO_ENVIO) {
        await new Promise<void>((resolve) => { soltarEnvio = resolve })
        return new Response(null, { status: 200 })
      }
      if (init.method === 'HEAD') return new Response(null, { status: 200 })
      return json(404, { error: 'nao_encontrado' })
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:logo-local')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('Salvar aparência mostra o UpLoader de 18 px e Salvando…', async () => {
    renderTela()
    await screen.findByRole('form', { name: 'Aparência' })
    await userEvent.click(screen.getByRole('button', { name: 'Salvar aparência' }))

    const botao = await screen.findByRole('button', { name: 'Salvando…' })
    expect(botao).toBeDisabled()
    expect(botao.querySelector('svg.up-loader[width="18"]')).not.toBeNull()
    soltarPut()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar aparência' })).toBeEnabled())
  })

  it('enviar o logo mostra o UpLoader de 18 px junto do Enviando…', async () => {
    renderTela()
    await screen.findByRole('form', { name: 'Aparência' })
    await userEvent.upload(screen.getByLabelText('Escolher logo'), new File(['abc'], 'logo.png', { type: 'image/png' }))

    const rotulo = (await screen.findByText('Enviando…')).closest('label') as HTMLElement
    expect(rotulo.querySelector('svg.up-loader[width="18"]')).not.toBeNull()
    soltarEnvio()
    await waitFor(() => expect(screen.queryByText('Enviando…')).toBeNull())
  })

  function expectLoader32AcimaDoTexto() {
    const texto = screen.getByText('Carregando…')
    const loader = document.querySelector('svg.up-loader[width="32"]') as SVGElement
    expect(loader).not.toBeNull()
    expect(texto.compareDocumentPosition(loader) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    expect(loader.parentElement).toBe(texto.parentElement)
    expect(texto.parentElement).toHaveClass('flex-col')
  }

  it('os acessos carregando mostram o UpLoader de 32 px acima do texto', async () => {
    fetchMock.mockImplementation((url: unknown) => (caminho(url) === '/me/acessos' ? new Promise(() => {}) : Promise.resolve(json(404, {}))))
    renderTela()

    expect(await screen.findByText('Carregando…')).toBeInTheDocument()
    expectLoader32AcimaDoTexto()
  })

  it('a configuração carregando mostra o UpLoader de 32 px acima do texto', async () => {
    fetchMock.mockImplementation((url: unknown) =>
      Promise.resolve(caminho(url) === '/me/acessos' ? json(200, acessos) : new Promise<Response>(() => {})),
    )
    const client = renderTela()

    // Espera os acessos lidos: antes disso o "Carregando…" na tela é o dos acessos, não o da configuração.
    await waitFor(() => expect(client.getQueryState(['acessos', 'tenant-1'])?.status).toBe('success'))
    await act(async () => {})
    expect(client.getQueryState(['config', 'tenant-1'])?.status).toBe('pending')
    expect(screen.getByText('Carregando…')).toBeInTheDocument()
    expectLoader32AcimaDoTexto()
  })
})
