import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'

import AuthGuard from './AuthGuard'
import ServiceGuard from './ServiceGuard'
import { useAuthStore } from '@/store/useAuthStore'
import { useTenants } from '@/hooks/useTenants'
import { comoMock } from '@/test/mocks'

// loader-da-marca S4 (C36 e C37): os dois guardas esperam com o UpLoader da marca, não com o círculo.

vi.mock('next/navigation', () => ({
  usePathname: () => '/posts',
  useRouter: () => ({ push: vi.fn() }),
}))
vi.mock('@/hooks/useTenants', () => ({ useTenants: vi.fn() }))
vi.mock('@/lib/pkce', () => ({ redirectToHostedUI: vi.fn() }))
vi.mock('./PendingTermsGate', () => ({ default: () => <div /> }))

function expectUpLoader56(container: HTMLElement) {
  const loader = screen.getByRole('img', { name: 'Carregando' })
  expect(loader).toHaveAttribute('width', '56')
  expect(loader).toHaveClass('up-loader')
  expect(container.querySelector('.animate-spin')).toBeNull()
}

describe('Guards espera', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    comoMock(useTenants).mockReturnValue({ tenants: [], tenantsLoaded: false })
    useAuthStore.setState({ isAuthenticated: true, hasHydrated: false, enabledServices: ['blog'], isAdmin: false, activeTenantId: 'tenant-1' })
  })

  it('AuthGuard mostra o UpLoader de 56 px com rótulo Carregando', () => {
    const { container } = render(<AuthGuard><p>conteúdo</p></AuthGuard>)

    expect(screen.getByRole('status', { name: 'Validando sessao' })).toBeInTheDocument()
    expectUpLoader56(container)
  })

  it('ServiceGuard mostra o UpLoader de 56 px com rótulo Carregando', () => {
    const { container } = render(<ServiceGuard><p>conteúdo</p></ServiceGuard>)

    expect(screen.getByRole('status', { name: 'Verificando servicos contratados' })).toBeInTheDocument()
    expectUpLoader56(container)
  })
})
