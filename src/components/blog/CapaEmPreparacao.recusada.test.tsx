import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'

import { CapaEmPreparacao } from './CapaEmPreparacao'
import { useAuthStore } from '@/store/useAuthStore'

// imagem-recusada-com-aviso S3: a imagem salva que não carrega consulta o estado e diz o motivo.
// Só o fetch (a fronteira HTTP) é trocado; blogApi e fetchWithAuth são os reais.

const URL_A = 'https://cdn.example/optimized/conta-1/abc123.webp'
const URL_B = 'https://cdn.example/optimized/conta-1/def456.webp'

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })
const estado = (id: string, status: string, motivo?: string) => json(200, { id, status, ...(motivo ? { motivo } : {}) })

const fetchMock = vi.fn()
let consultas: string[]
let resposta: (id: string) => Response | Promise<Response>

const consultasDe = (id: string) => consultas.filter((c) => c === id).length
const avancar = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
const falhar = async () => {
  fireEvent.error(screen.getByRole('img', { name: 'Capa do post' }))
  await avancar(0)
}
const quadro = (nome: string) => screen.queryByRole('img', { name: nome })

describe('CapaEmPreparacao - estado da imagem', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock.mockReset()
    consultas = []
    resposta = (id) => estado(id, 'processando')
    fetchMock.mockImplementation((url: unknown) => {
      const rota = /\/admin\/blog\/media\/([^/]+)$/.exec(String(url))
      if (rota) {
        consultas.push(rota[1])
        return Promise.resolve(resposta(rota[1]))
      }
      return Promise.reject(new Error(`fetch inesperado: ${String(url)}`))
    })
    vi.stubGlobal('fetch', fetchMock)
    useAuthStore.setState({ token: 'tok-1', activeTenantId: 'tenant-1', isAdmin: true })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('consulta o estado uma vez pelo id da URL da CDN', async () => {
    render(<CapaEmPreparacao src={URL_A} />)
    await falhar()
    expect(consultas).toEqual(['abc123'])
    await avancar(121_000)
    expect(consultasDe('abc123')).toBe(1)
  })

  it('URL fora do padrao da CDN nao consulta o estado', async () => {
    const urls = [
      'https://cdn.example/logo.png',
      'https://cdn.example/optimized/conta-1/abc123.png',
      'https://cdn.example/optimized/abc123.webp',
      'http://cdn.example/optimized/conta-1/abc123.webp',
    ]
    for (const url of urls) {
      const { unmount } = render(<CapaEmPreparacao src={url} />)
      await falhar()
      await avancar(5000)
      expect(quadro('A imagem está sendo preparada.')).toBeInTheDocument()
      unmount()
    }
    expect(consultas).toEqual([])
  })

  it('recusada ou erro mostra a frase do motivo na hora', async () => {
    const casos: [string, string, string][] = [
      ['recusada', 'type', 'o arquivo não é uma imagem JPEG, PNG ou WebP. Troque a imagem.'],
      ['recusada', 'size', 'o arquivo passa de 10 MB. Troque a imagem.'],
      ['recusada', 'pixels', 'a imagem passa de 25 megapixels. Troque a imagem.'],
      ['recusada', 'decode', 'o arquivo está corrompido ou não pôde ser lido. Troque a imagem.'],
      ['erro', 'falha', 'houve uma falha no processamento. Envie a imagem de novo.'],
    ]
    for (const [status, motivo, frase] of casos) {
      resposta = (id) => estado(id, status, motivo)
      const { unmount } = render(<CapaEmPreparacao src={URL_A} />)
      await falhar()
      expect(quadro(`A imagem não pôde ser usada: ${frase}`)).toBeInTheDocument()
      expect(quadro('A imagem está sendo preparada.')).not.toBeInTheDocument()
      expect(screen.queryByRole('img', { name: 'Capa do post' })).not.toBeInTheDocument()
      unmount()
    }
  })

  it('processando, pronta ou consulta que falha seguem como hoje', async () => {
    const respostas: Array<(id: string) => Response | Promise<Response>> = [
      (id) => estado(id, 'processando'),
      (id) => estado(id, 'pronta'),
      () => Promise.reject(new TypeError('Failed to fetch')),
      () => json(500, { error: 'falha' }),
    ]
    const tentativas: string[] = []
    class Sonda {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(valor: string) {
        tentativas.push(valor)
      }
    }
    vi.stubGlobal('Image', Sonda)
    for (const r of respostas) {
      resposta = r
      tentativas.length = 0
      const { unmount } = render(<CapaEmPreparacao src={URL_A} />)
      await falhar()
      expect(quadro('A imagem está sendo preparada.')).toBeInTheDocument()
      await avancar(3000)
      expect(tentativas).toHaveLength(1)
      await avancar(6000)
      expect(tentativas).toHaveLength(3)
      await avancar(111_000)
      expect(quadro('A imagem não ficou pronta.')).toBeInTheDocument()
      unmount()
    }
  })

  it('trocar o src consulta o id novo e ignora a resposta antiga', async () => {
    let liberarA: (r: Response) => void = () => {}
    resposta = (id) =>
      id === 'abc123' ? new Promise<Response>((r) => (liberarA = r)) : estado(id, 'processando')
    const { rerender } = render(<CapaEmPreparacao src={URL_A} />)
    await falhar()
    rerender(<CapaEmPreparacao src={URL_B} />)
    expect(screen.getByRole('img', { name: 'Capa do post' })).toHaveAttribute('src', URL_B)
    await falhar()
    expect(consultas).toEqual(['abc123', 'def456'])
    await act(async () => {
      liberarA(estado('abc123', 'recusada', 'size'))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(quadro('A imagem está sendo preparada.')).toBeInTheDocument()
    expect(screen.queryByText(/não pôde ser usada/)).not.toBeInTheDocument()
  })

  it('recusada e depois troca do src volta a mostrar a imagem nova', async () => {
    resposta = (id) => (id === 'abc123' ? estado(id, 'recusada', 'size') : estado(id, 'processando'))
    const { rerender } = render(<CapaEmPreparacao src={URL_A} />)
    await falhar()
    expect(screen.getByText(/não pôde ser usada/)).toBeInTheDocument()
    rerender(<CapaEmPreparacao src={URL_B} />)
    expect(screen.getByRole('img', { name: 'Capa do post' })).toHaveAttribute('src', URL_B)
  })
})
