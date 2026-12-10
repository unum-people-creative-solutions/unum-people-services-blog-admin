import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'

import PostForm from './PostForm'
import { useAuthStore } from '@/store/useAuthStore'

// spec: blog-gratuito BGR-30 (cota de imagens no envio da capa). Só o fetch é trocado.

const fetchMock = vi.fn()
const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })

async function escolherCapa() {
  render(<PostForm onSubmit={vi.fn()} isLoading={false} podeEnviarImagem />)
  const input = document.querySelector('input[type="file"]')
  if (!input) throw new Error('input de arquivo ausente')
  fireEvent.change(input, { target: { files: [new File([new Uint8Array(10)], 'foto.png', { type: 'image/png' })] } })
}

describe('Envio de imagem do post com a cota cheia', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', isAuthenticated: true, isAdmin: true })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('mostra a mensagem da cota no lugar do erro de envio', async () => {
    fetchMock.mockResolvedValue(json(409, { error: 'cota_de_imagens' }))
    await escolherCapa()
    expect(await screen.findByText('Seu blog chegou aos 500 MB de imagens do plano gratuito.')).toBeInTheDocument()
    expect(screen.queryByText('cota_de_imagens')).not.toBeInTheDocument()
    expect(screen.queryByText('Falha ao iniciar upload')).not.toBeInTheDocument()
  })

  it('outro 409 não vira mensagem da cota', async () => {
    fetchMock.mockResolvedValue(json(409, { error: 'conflito' }))
    await escolherCapa()
    expect(await screen.findByText('conflito')).toBeInTheDocument()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(screen.queryByText(/500 MB/)).not.toBeInTheDocument()
  })
})
