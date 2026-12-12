import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'

import VoltaDaMetaPage from './page'

// loader-da-marca S4 (C48): enquanto a página não leu a URL (Suspense), o UpLoader de 32 px fica acima do texto.

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => {
    throw new Promise(() => {})
  },
}))

describe('Volta da conexão das redes espera', () => {
  it('o fallback mostra o UpLoader de 32 px acima do texto', () => {
    render(<VoltaDaMetaPage />)

    const texto = screen.getByText('Carregando...')
    const loader = document.querySelector('svg.up-loader[width="32"]') as SVGElement
    expect(loader).not.toBeNull()
    expect(texto.compareDocumentPosition(loader) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    expect(loader.parentElement).toBe(texto.parentElement)
    expect(texto.parentElement).toHaveClass('flex-col')
  })
})
