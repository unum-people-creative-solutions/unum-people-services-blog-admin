import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

import AuthCallbackPage from './page'
import { exchangeCodeForTokens } from '@/lib/pkce'
import { comoMock } from '@/test/mocks'

// loader-da-marca S4 (C38): a volta do login espera com o UpLoader da marca e mantém os textos de hoje.

vi.mock('next/navigation', () => ({ useRouter: vi.fn(), useSearchParams: vi.fn() }))
vi.mock('jwt-decode', () => ({ jwtDecode: vi.fn() }))
vi.mock('@/store/useAuthStore', () => ({
  useAuthStore: Object.assign(
    (selector: (estado: { setAuth: () => void }) => unknown) => selector({ setAuth: vi.fn() }),
    { getState: () => ({ logout: vi.fn() }) },
  ),
}))
vi.mock('@/lib/api', () => ({ blogApi: { listPosts: vi.fn() }, acessosApi: { get: vi.fn() } }))
vi.mock('@/lib/pkce', () => ({
  exchangeCodeForTokens: vi.fn(),
  redirectToHostedUI: vi.fn(),
  PKCE_VERIFIER_STORAGE_KEY: 'pkce_code_verifier',
  AUTH_RETURN_TO_STORAGE_KEY: 'auth_return_to',
}))

describe('Volta do login espera', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    comoMock(useRouter).mockReturnValue({ push: vi.fn() })
  })

  it('mostra o UpLoader de 56 px com rótulo Carregando e mantém o texto', () => {
    // O código volta na URL e a troca por tokens não termina: a tela fica esperando.
    comoMock(useSearchParams).mockReturnValue({ get: (chave: string) => (chave === 'code' ? 'abc' : null) })
    window.sessionStorage.setItem('pkce_code_verifier', 'verificador')
    comoMock(exchangeCodeForTokens).mockReturnValue(new Promise(() => {}))
    const espera = render(<AuthCallbackPage />)

    const loader = screen.getByRole('img', { name: 'Carregando' })
    expect(loader).toHaveAttribute('width', '56')
    expect(loader).toHaveClass('up-loader')
    expect(screen.getByRole('heading', { name: 'Concluindo login...' })).toBeInTheDocument()
    expect(espera.container.querySelector('.animate-spin')).toBeNull()
    espera.unmount()

    // Enquanto a página nem leu a URL (Suspense), o texto "Carregando..." fica e o UpLoader vem junto.
    comoMock(useSearchParams).mockImplementation(() => {
      throw new Promise(() => {})
    })
    const suspensa = render(<AuthCallbackPage />)
    expect(screen.getByText('Carregando...')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Carregando' })).toHaveAttribute('width', '56')
    expect(suspensa.container.querySelector('.animate-spin')).toBeNull()
  })
})
