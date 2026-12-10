import { render, screen, waitFor } from '@testing-library/react'
import { act } from 'react'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'

import Providers from './Providers'
import { useAuthStore } from '@/store/useAuthStore'

// spec: blog-gratuito BGR-34 (presença uma vez por sessão do navegador e por empresa).

const fetchMock = vi.fn()

function chamadasDePresenca() {
  return fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/admin/blog/presenca'))
}

function entrar(tenant: string | null, autenticado = true) {
  useAuthStore.setState({ token: 'tok', activeTenantId: tenant, isAuthenticated: autenticado })
}

describe('Presença do painel', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    sessionStorage.clear()
    entrar('tenant-1')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('chama POST /admin/blog/presenca uma vez, sem mostrar nada', async () => {
    const { container } = render(
      <Providers>
        <p>filho</p>
      </Providers>,
    )
    await waitFor(() => expect(chamadasDePresenca()).toHaveLength(1))
    const [, init] = chamadasDePresenca()[0]
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('X-Tenant-ID')).toBe('tenant-1')
    expect(container).toHaveTextContent('filho')
    expect(container.textContent).toBe('filho')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('uma vez por sessão do navegador e por empresa', async () => {
    const primeira = render(<Providers><p>a</p></Providers>)
    await waitFor(() => expect(chamadasDePresenca()).toHaveLength(1))
    primeira.unmount()

    // remontar na mesma sessão e empresa: não chama de novo
    const segunda = render(<Providers><p>a</p></Providers>)
    await new Promise((r) => setTimeout(r, 20))
    expect(chamadasDePresenca()).toHaveLength(1)

    // trocar de empresa: chama uma vez para a nova
    act(() => entrar('tenant-2'))
    await waitFor(() => expect(chamadasDePresenca()).toHaveLength(2))
    expect(new Headers(chamadasDePresenca()[1][1].headers).get('X-Tenant-ID')).toBe('tenant-2')
    segunda.unmount()

    // nova sessão do navegador: chama de novo
    sessionStorage.clear()
    entrar('tenant-1')
    render(<Providers><p>a</p></Providers>)
    await waitFor(() => expect(chamadasDePresenca()).toHaveLength(3))
  })

  it('falha da presença não mostra mensagem e o painel segue', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'falha_interna' }), { status: 500 }))
    const { container, unmount } = render(<Providers><p>filho</p></Providers>)
    await waitFor(() => expect(chamadasDePresenca()).toHaveLength(1))
    await new Promise((r) => setTimeout(r, 20))
    expect(container.textContent).toBe('filho')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    unmount()

    sessionStorage.clear()
    fetchMock.mockRejectedValueOnce(new TypeError('rede caiu'))
    const outra = render(<Providers><p>filho</p></Providers>)
    await waitFor(() => expect(chamadasDePresenca()).toHaveLength(2))
    await new Promise((r) => setTimeout(r, 20))
    expect(outra.container.textContent).toBe('filho')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('sem sessão ou sem empresa não chama', async () => {
    entrar('tenant-1', false)
    const a = render(<Providers><p>x</p></Providers>)
    await new Promise((r) => setTimeout(r, 20))
    a.unmount()
    entrar(null, true)
    render(<Providers><p>x</p></Providers>)
    await new Promise((r) => setTimeout(r, 20))
    expect(chamadasDePresenca()).toHaveLength(0)
  })
})
