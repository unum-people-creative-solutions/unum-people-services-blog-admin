import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useRouter, useSearchParams } from 'next/navigation'

import VoltaDaMetaPage from './page'
import { ErroDaApi, redesApi } from '@/lib/api'
import { CHAVE_DO_STATE } from '@/lib/redes'
import { chaveDasRedes } from '@/hooks/useRedesDoBlog'
import { useAuthStore } from '@/store/useAuthStore'
import { comoMock } from '@/test/mocks'

// plano blog-redes S1 AC 7 a 11; door 1: /configuracoes/redes/callback.

vi.mock('next/navigation', () => ({ useRouter: vi.fn(), useSearchParams: vi.fn() }))
vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...real, redesApi: { conectar: vi.fn(), escolherPagina: vi.fn() } }
})

const push = vi.fn()
const REDIRECT = () => `${window.location.origin}/configuracoes/redes/callback`

function naUrl(params: Record<string, string>) {
  comoMock(useSearchParams).mockReturnValue(new URLSearchParams(params))
}

function renderVolta(client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }), estrito = false) {
  const arvore = (
    <QueryClientProvider client={client}>
      <VoltaDaMetaPage />
    </QueryClientProvider>
  )
  return { client, ...render(estrito ? <React.StrictMode>{arvore}</React.StrictMode> : arvore) }
}

const DUAS_PAGINAS = {
  conectada: false,
  paginas: [
    { id: 'pg-1', nome: 'Clínica Vida', instagram: 'clinicavida' },
    { id: 'pg-2', nome: 'Padaria Nova', instagram: '' },
  ],
}

describe('Volta da Meta', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.sessionStorage.clear()
    window.sessionStorage.setItem(CHAVE_DO_STATE, 'estado-bom')
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    comoMock(useRouter).mockReturnValue({ push })
    naUrl({ code: 'codigo-1', state: 'estado-bom' })
    comoMock(redesApi.conectar).mockResolvedValue({ conectada: true })
    comoMock(redesApi.escolherPagina).mockResolvedValue({})
  })

  it('code e state conferem: chama conectar com code e redirect_uri e apaga o state', async () => {
    renderVolta()
    await waitFor(() => expect(redesApi.conectar).toHaveBeenCalledTimes(1))
    expect(redesApi.conectar).toHaveBeenCalledWith('codigo-1', REDIRECT())
    expect(REDIRECT()).toMatch(/\/configuracoes\/redes\/callback$/)
    expect(window.sessionStorage.getItem(CHAVE_DO_STATE)).toBeNull()
  })

  it('conectada true volta a /configuracoes e invalida a consulta das redes', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(chaveDasRedes('tenant-1'), { disponivel: true })
    renderVolta(client)
    await waitFor(() => expect(push).toHaveBeenCalledWith('/configuracoes'))
    expect(client.getQueryState(chaveDasRedes('tenant-1'))?.isInvalidated).toBe(true)
  })

  it('state ausente não chama a API e mostra o aviso com o link para as configurações', async () => {
    naUrl({ code: 'codigo-1' })
    renderVolta()
    expect(await screen.findByText('Não foi possível conectar. Tente de novo.')).toBeInTheDocument()
    expect(redesApi.conectar).not.toHaveBeenCalled()
    expect(screen.getByRole('link')).toHaveAttribute('href', '/configuracoes')
  })

  it('state diferente não chama a API e mostra o aviso com o link para as configurações', async () => {
    naUrl({ code: 'codigo-1', state: 'estado-de-outro' })
    renderVolta()
    expect(await screen.findByText('Não foi possível conectar. Tente de novo.')).toBeInTheDocument()
    expect(redesApi.conectar).not.toHaveBeenCalled()
    expect(screen.getByRole('link')).toHaveAttribute('href', '/configuracoes')
  })

  it('error na volta mostra Conexão cancelada. sem chamar a API', async () => {
    naUrl({ error: 'access_denied', state: 'estado-bom' })
    renderVolta()
    expect(await screen.findByText('Conexão cancelada.')).toBeInTheDocument()
    expect(redesApi.conectar).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })

  it('conectar é chamado uma vez mesmo com a página montada duas vezes', async () => {
    renderVolta(undefined, true)
    await waitFor(() => expect(push).toHaveBeenCalledWith('/configuracoes'))
    expect(redesApi.conectar).toHaveBeenCalledTimes(1)
  })

  it('conectada false lista as Páginas com nome e @instagram', async () => {
    comoMock(redesApi.conectar).mockResolvedValue(DUAS_PAGINAS)
    renderVolta()
    expect(await screen.findByRole('button', { name: /Clínica Vida/ })).toHaveTextContent('@clinicavida')
    expect(screen.getByRole('button', { name: /Padaria Nova/ })).not.toHaveTextContent('@')
    expect(push).not.toHaveBeenCalled()
  })

  it('escolher uma Página chama PUT pagina com o page_id e volta a /configuracoes', async () => {
    comoMock(redesApi.conectar).mockResolvedValue(DUAS_PAGINAS)
    renderVolta()
    await userEvent.click(await screen.findByRole('button', { name: /Padaria Nova/ }))
    await waitFor(() => expect(redesApi.escolherPagina).toHaveBeenCalledWith('pg-2'))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/configuracoes'))
  })

  it('409 sem_paginas mostra a regra e o link para criar a Página em outra aba', async () => {
    comoMock(redesApi.conectar).mockRejectedValue(new ErroDaApi('sem_paginas', 409))
    renderVolta()
    expect(
      await screen.findByText(
        'Sua conta do Facebook não gerencia nenhuma Página. A publicação nas redes funciona só em Página do Facebook, não no perfil pessoal.',
      ),
    ).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'Criar uma Página no Facebook' })
    expect(link).toHaveAttribute('href', 'https://www.facebook.com/pages/create')
    expect(link).toHaveAttribute('target', '_blank')
    expect(push).not.toHaveBeenCalled()
  })

  it('o link de criar a Página tem rel noopener noreferrer', async () => {
    comoMock(redesApi.conectar).mockRejectedValue(new ErroDaApi('sem_paginas', 409))
    renderVolta()
    const link = await screen.findByRole('link', { name: 'Criar uma Página no Facebook' })
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('o link de criar a Página só aparece em sem_paginas', async () => {
    comoMock(redesApi.conectar).mockRejectedValue(new ErroDaApi('meta_recusou', 502))
    const generica = renderVolta()
    expect(await screen.findByText('Não foi possível conectar. Tente de novo.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Criar uma Página no Facebook' })).not.toBeInTheDocument()
    generica.unmount()

    window.sessionStorage.setItem(CHAVE_DO_STATE, 'estado-bom')
    comoMock(redesApi.conectar).mockResolvedValue(DUAS_PAGINAS)
    comoMock(redesApi.escolherPagina).mockRejectedValue(new ErroDaApi('escolha_expirada', 409))
    renderVolta()
    await userEvent.click(await screen.findByRole('button', { name: /Clínica Vida/ }))
    expect(await screen.findByText('O tempo para escolher a Página acabou. Conecte de novo.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Criar uma Página no Facebook' })).not.toBeInTheDocument()
  })

  it('409 escolha_expirada ao escolher mostra a mensagem do tempo esgotado', async () => {
    comoMock(redesApi.conectar).mockResolvedValue(DUAS_PAGINAS)
    comoMock(redesApi.escolherPagina).mockRejectedValue(new ErroDaApi('escolha_expirada', 409))
    renderVolta()
    await userEvent.click(await screen.findByRole('button', { name: /Clínica Vida/ }))
    expect(await screen.findByText('O tempo para escolher a Página acabou. Conecte de novo.')).toBeInTheDocument()
    expect(push).not.toHaveBeenCalled()
  })

  it('502 mostra Não foi possível conectar. Tente de novo.', async () => {
    comoMock(redesApi.conectar).mockRejectedValue(new ErroDaApi('meta_recusou', 502))
    renderVolta()
    expect(await screen.findByText('Não foi possível conectar. Tente de novo.')).toBeInTheDocument()
    expect(push).not.toHaveBeenCalled()
  })

  it('503 mostra Não foi possível conectar. Tente de novo.', async () => {
    comoMock(redesApi.conectar).mockRejectedValue(new ErroDaApi('redes_indisponivel', 503))
    renderVolta()
    expect(await screen.findByText('Não foi possível conectar. Tente de novo.')).toBeInTheDocument()
    expect(push).not.toHaveBeenCalled()
  })
})
