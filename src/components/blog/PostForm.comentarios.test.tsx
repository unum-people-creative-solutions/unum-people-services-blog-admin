import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import PostForm from './PostForm'

// blog-comentarios S3: a opção por post só existe quando o blog aceita comentários.

describe('PostForm: comentários por post', () => {
  it('mostra Permitir comentários neste post nos modos publicar e aprovar', () => {
    for (const modo of ['publicar', 'aprovar'] as const) {
      const { unmount } = render(<PostForm onSubmit={vi.fn()} isLoading={false} comentariosModo={modo} />)
      expect(screen.getByRole('checkbox', { name: 'Permitir comentários neste post' })).toBeInTheDocument()
      unmount()
    }
  })

  it('no modo desligados não mostra a opção', () => {
    render(<PostForm onSubmit={vi.fn()} isLoading={false} comentariosModo="desligados" />)
    expect(screen.queryByText('Permitir comentários neste post')).not.toBeInTheDocument()
  })
})
