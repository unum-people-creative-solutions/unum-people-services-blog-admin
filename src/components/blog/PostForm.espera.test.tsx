import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'

import PostForm from './PostForm'
import type { Post } from '@/lib/api'
import { clearSessionImageUrls, registerSessionImageUrl } from '@/lib/sessionImageUrls'

// loader-da-marca S2: do clique até a resposta da API, "Salvar Post" e "Salvar e Publicar" mostram
// o UpLoader no botão e uma camada de espera sobre o formulário, e um segundo clique não vale.

const COVER = 'https://cdn.example/optimized/cover.webp'
const onSubmit = vi.fn()
const fetchMock = vi.fn()

function rascunho(sobrescreve: Partial<Post> = {}): Post {
  return {
    id: 'post-1',
    title: 'Novo Título Legal',
    slug: 'novo-titulo-legal',
    excerpt: 'Este é um excelente resumo com mais de dez caracteres.',
    content_md: 'Este é o conteúdo do post que precisa ter mais de vinte caracteres.',
    cover_image_url: COVER,
    status: 'DRAFT',
    tags: [],
    author_id: 'author-1',
    created_at: '2026-06-11T12:00:00Z',
    updated_at: '2026-06-11T12:00:00Z',
    ...sobrescreve,
  }
}

function formulario(isLoading = false, initialData: Post = rascunho()) {
  return <PostForm onSubmit={onSubmit} isLoading={isLoading} podeEnviarImagem podePublicar initialData={initialData} />
}

async function passar(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

function botaoSalvar() {
  return screen.getByRole('button', { name: /^salvar post$|^salvando…$/i })
}

function botaoPublicar() {
  return screen.getByRole('button', { name: /^salvar e publicar$|^publicando…$/i })
}

/** O UpLoader dentro de `onde`, de largura `largura`; null quando não há. */
function loaderDe(onde: HTMLElement, largura: number) {
  return onde.querySelector(`svg.up-loader[width="${largura}"]`)
}

describe('PostForm espera', () => {
  beforeEach(() => {
    onSubmit.mockReset()
    fetchMock.mockReset()
    // A capa desta aba nunca chega ao 200: a espera vai até os 15 s.
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }))
    clearSessionImageUrls()
    registerSessionImageUrl(COVER)
    vi.stubGlobal('fetch', fetchMock)
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    clearSessionImageUrls()
  })

  async function abrirEPublicar() {
    render(formulario())
    await passar(0)
    fireEvent.click(botaoPublicar())
    await passar(0)
  }

  it('Salvar e Publicar mostra o UpLoader de 18 px e Publicando… no botão desde o clique', async () => {
    await abrirEPublicar()
    expect(onSubmit).not.toHaveBeenCalled()

    const publicar = screen.getByRole('button', { name: 'Publicando…' })
    expect(loaderDe(publicar, 18)).not.toBeNull()
    expect(screen.queryByRole('button', { name: /^salvar e publicar$/i })).toBeNull()
  })

  it('Salvar e Publicar desliga os dois botões de ação desde o clique', async () => {
    render(formulario())
    await passar(0)
    expect(botaoSalvar()).toBeEnabled()
    expect(botaoPublicar()).toBeEnabled()

    fireEvent.click(botaoPublicar())
    await passar(0)

    expect(botaoSalvar()).toBeDisabled()
    expect(botaoPublicar()).toBeDisabled()
  })

  it('Salvar e Publicar cobre o formulário com a camada Publicando o post… e o UpLoader de 84 px', async () => {
    render(formulario())
    await passar(0)
    expect(screen.queryByRole('status')).toBeNull()

    fireEvent.click(botaoPublicar())
    await passar(0)

    const camada = screen.getByRole('status')
    expect(camada).toHaveTextContent('Publicando o post…')
    expect(loaderDe(camada, 84)).not.toBeNull()
    // A camada está dentro do formulário, que ela cobre.
    expect(camada.closest('form')).not.toBeNull()
  })

  it('Salvar Post mostra o UpLoader de 18 px e Salvando… e desliga os dois botões', async () => {
    render(formulario())
    await passar(0)

    fireEvent.click(botaoSalvar())
    await passar(0)

    expect(onSubmit).toHaveBeenCalledTimes(1)
    const salvar = screen.getByRole('button', { name: 'Salvando…' })
    expect(loaderDe(salvar, 18)).not.toBeNull()
    expect(salvar).toBeDisabled()
    expect(screen.getByRole('button', { name: /^salvar e publicar$/i })).toBeDisabled()
  })

  it('Salvar Post cobre o formulário com a camada Salvando o post… e o UpLoader de 84 px', async () => {
    render(formulario())
    await passar(0)

    fireEvent.click(botaoSalvar())
    await passar(0)

    const camada = screen.getByRole('status')
    expect(camada).toHaveTextContent('Salvando o post…')
    expect(loaderDe(camada, 84)).not.toBeNull()
  })

  it('dois cliques em Salvar e Publicar com a capa em preparo fazem uma chamada só', async () => {
    render(formulario())
    await passar(0)
    const publicar = botaoPublicar()

    // Os dois cliques chegam antes de o formulário revalidar e desligar o botão.
    fireEvent.click(publicar)
    fireEvent.click(publicar)
    await passar(0)
    fireEvent.click(publicar)
    await passar(15000)

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ status: 'PUBLISHED' }))
  })

  it('dois cliques em Salvar Post fazem uma chamada só', async () => {
    render(formulario())
    await passar(0)
    const salvar = botaoSalvar()

    fireEvent.click(salvar)
    fireEvent.click(salvar)
    await passar(0)
    fireEvent.click(salvar)
    await passar(0)

    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('clicar em Salvar Post enquanto Salvar e Publicar espera a capa não faz segunda chamada', async () => {
    render(formulario())
    await passar(0)
    const salvar = botaoSalvar()

    fireEvent.click(botaoPublicar())
    await passar(1000)
    fireEvent.click(salvar)
    await passar(0)
    await passar(15000)

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ status: 'PUBLISHED' }))
  })

  it('link de vídeo recusado não liga a espera', async () => {
    render(formulario(false, rascunho({ cover_image_url: undefined, video_url: 'https://vimeo.com/123456' })))
    await passar(0)

    fireEvent.click(botaoPublicar())
    await passar(0)

    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByText('Publicando…')).toBeNull()
    expect(botaoSalvar()).toBeEnabled()
    expect(botaoPublicar()).toBeEnabled()
    expect(screen.getByText(/Use um link do YouTube/)).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('formulário inválido não liga a espera', async () => {
    render(formulario(false, rascunho({ title: '' })))
    await passar(0)

    fireEvent.click(botaoPublicar())
    await passar(0)

    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByText('Publicando…')).toBeNull()
    expect(botaoSalvar()).toBeEnabled()
    expect(botaoPublicar()).toBeEnabled()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('a camada continua depois da capa até a resposta da API', async () => {
    const { rerender } = render(formulario())
    await passar(0)

    fireEvent.click(botaoPublicar())
    await passar(15000)
    expect(onSubmit).toHaveBeenCalledTimes(1)

    // A capa já foi esperada e o onSubmit já saiu: a API ainda não respondeu.
    expect(within(screen.getByRole('status')).getByText('Publicando o post…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Publicando…' })).toBeDisabled()

    rerender(formulario(true))
    await passar(0)
    expect(screen.getByRole('status')).toHaveTextContent('Publicando o post…')
    expect(screen.getByRole('button', { name: 'Publicando…' })).toBeDisabled()

    // A resposta chegou.
    rerender(formulario(false))
    await passar(0)
    expect(screen.queryByRole('status')).toBeNull()
    expect(botaoSalvar()).toBeEnabled()
    expect(botaoPublicar()).toBeEnabled()
    expect(botaoPublicar()).toHaveTextContent('Salvar e Publicar')
  })
})
