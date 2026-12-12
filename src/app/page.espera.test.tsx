import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'

import RootPage from './page'

// loader-da-marca S4 (C35): a tela de entrada espera com o UpLoader da marca, não com o círculo.

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }))

describe('Entrada espera', () => {
  it('mostra o UpLoader de 56 px com rótulo Carregando', () => {
    const { container } = render(<RootPage />)

    const loader = screen.getByRole('img', { name: 'Carregando' })
    expect(loader).toHaveAttribute('width', '56')
    expect(loader).toHaveClass('up-loader')
    expect(container.querySelector('.animate-spin')).toBeNull()
  })
})
