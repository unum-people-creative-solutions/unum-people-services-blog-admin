import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import PublicarNasRedes from './PublicarNasRedes'
import { redesApi, type RedesDoPost } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'
import { comoMock } from '@/test/mocks'

// loader-da-marca S3 (C34): "Publicar nas redes" em andamento mostra o UpLoader junto do texto.

vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...real, redesApi: { doPost: vi.fn(), publicar: vi.fn() } }
})

const REDES: RedesDoPost = {
  facebook: { conectado: true, publicado_em: null },
  instagram: { conectado: false, publicado_em: null, capa_pronta: false },
  legendas: { facebook: 'Legenda sugerida do Facebook', instagram: '' },
}

function renderJanela() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <PublicarNasRedes postId="post-1" aoFechar={vi.fn()} />
    </QueryClientProvider>,
  )
}

describe('Publicar nas redes espera', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
  })

  it('o botão mostra o UpLoader de 18 px junto do Publicando…', async () => {
    comoMock(redesApi.doPost).mockResolvedValue(REDES)
    comoMock(redesApi.publicar).mockReturnValue(new Promise(() => {}))
    renderJanela()
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Facebook' }))
    await userEvent.click(screen.getByRole('button', { name: 'Publicar nas redes' }))

    const botao = await screen.findByRole('button', { name: 'Publicando…' })
    expect(botao).toBeDisabled()
    expect(botao.querySelector('svg.up-loader[width="18"]')).not.toBeNull()
  })

  it('carregando as redes mostra o UpLoader de 18 px e mantém o texto', async () => {
    comoMock(redesApi.doPost).mockReturnValue(new Promise(() => {}))
    renderJanela()

    const texto = await screen.findByText('Carregando as redes…')
    expect(texto.parentElement?.querySelector('svg.up-loader[width="18"]')).not.toBeNull()
    expect(document.querySelector('.animate-spin')).toBeNull()
  })
})
