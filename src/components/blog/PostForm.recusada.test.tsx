import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import '@testing-library/jest-dom'

import PostForm from './PostForm'
import { clearSessionImageUrls, registerRefusedImageUrl } from '@/lib/sessionImageUrls'
import type { Post } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'

// imagem-recusada-com-aviso S1: a capa enviada que a API recusa sai do formulário com o motivo.
// Só o fetch e o XMLHttpRequest (as fronteiras HTTP) são trocados; PostForm, usePreviaLocal, a vigia,
// blogApi e fetchWithAuth são os reais. O relógio é falso para os prazos.

const PUBLICA = 'https://cdn.example/optimized/conta-1/m-1.webp'
const PUBLICA_2 = 'https://cdn.example/optimized/conta-1/m-2.webp'
const UPLOAD = 'https://bucket.s3.example/incoming/conta-1/m-1?X-Amz-Signature=secret'

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })
const estado = (id: string, status: string, motivo?: string) => json(200, { id, status, ...(motivo ? { motivo } : {}) })

class ControlledXHR {
  status = 0
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  upload = { onprogress: null as ((event: ProgressEvent) => void) | null }
  open = vi.fn()
  setRequestHeader = vi.fn()
  send = vi.fn()
}

const onSubmit = vi.fn()
const fetchMock = vi.fn()
let xhrs: ControlledXHR[]
let cabecas: string[]
let consultas: string[]
let statusDaCabeca: (numero: number) => number
let respostaDoEstado: (id: string, numero: number) => Response | Promise<Response>
let criarBlob: MockInstance
let liberarBlob: MockInstance
let publicas: Record<string, string>

const consultasDe = (id: string) => consultas.filter((c) => c === id).length
const avancar = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

function renderForm() {
  return render(<PostForm onSubmit={onSubmit} isLoading={false} podeEnviarImagem podePublicar />)
}

// Escolhe o arquivo, deixa o presign responder e termina o PUT (200) do envio de ordem `n` (0, 1, ...).
async function enviarCapa(n = 0, nome = 'capa.png') {
  const entrada = document.querySelector('input[type="file"]')!
  fireEvent.change(entrada, { target: { files: [new File(['abc'], nome, { type: 'image/png' })] } })
  await avancar(0)
  expect(xhrs).toHaveLength(n + 1)
  act(() => {
    xhrs[n].status = 200
    xhrs[n].onload?.()
  })
  await avancar(0)
}

async function preencherESalvar() {
  fireEvent.change(screen.getByLabelText(/título do post/i), { target: { value: 'Novo Título Legal' } })
  fireEvent.change(screen.getByLabelText(/resumo \(excerpt\)/i), {
    target: { value: 'Este é um excelente resumo com mais de dez caracteres.' },
  })
  fireEvent.change(screen.getByPlaceholderText(/digite o conteúdo em markdown/i), {
    target: { value: 'Este é o conteúdo do post que precisa ter mais de vinte caracteres.' },
  })
  fireEvent.click(screen.getByRole('button', { name: /salvar post/i }))
  await avancar(50)
}

const capa = () => screen.queryByRole('img', { name: 'Capa do post' })
const alerta = () => screen.queryByRole('alert')

describe('PostForm - imagem recusada', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    onSubmit.mockReset()
    fetchMock.mockReset()
    clearSessionImageUrls()
    cabecas = []
    consultas = []
    statusDaCabeca = () => 404
    xhrs = []
    publicas = { 0: PUBLICA, 1: PUBLICA_2 }
    respostaDoEstado = (id) => estado(id, 'processando')
    let presigns = 0
    fetchMock.mockImplementation((url: unknown, init: RequestInit = {}) => {
      const alvo = String(url)
      if (init.method === 'HEAD') {
        cabecas.push(alvo)
        return Promise.resolve(new Response(null, { status: statusDaCabeca(cabecas.length) }))
      }
      if (alvo.endsWith('/admin/blog/media/upload-url')) {
        const n = presigns++
        return Promise.resolve(json(200, { upload_url: UPLOAD, public_url: publicas[n], media_id: `m-${n + 1}` }))
      }
      const rota = /\/admin\/blog\/media\/([^/]+)$/.exec(alvo)
      if (rota) {
        consultas.push(rota[1])
        return Promise.resolve(respostaDoEstado(rota[1], consultasDe(rota[1])))
      }
      return Promise.reject(new Error(`fetch inesperado: ${alvo}`))
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal(
      'XMLHttpRequest',
      class extends ControlledXHR {
        constructor() {
          super()
          xhrs.push(this)
        }
      },
    )
    criarBlob = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:capa')
    liberarBlob = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    useAuthStore.setState({ token: 'tok-1', activeTenantId: 'tenant-1', isAdmin: true })
  })

  afterEach(() => {
    criarBlob.mockRestore()
    liberarBlob.mockRestore()
    vi.unstubAllGlobals()
    vi.useRealTimers()
    clearSessionImageUrls()
  })

  it('capa recusada por type sai do formulario com o alerta', async () => {
    respostaDoEstado = (id) => estado(id, 'recusada', 'type')
    renderForm()
    await enviarCapa()

    expect(xhrs[0].open).toHaveBeenCalledWith('PUT', UPLOAD, true)
    expect(capa()).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /fazer upload de imagem/i })).toBeInTheDocument()
    expect(liberarBlob).toHaveBeenCalledWith('blob:capa')
    expect(alerta()?.textContent?.trim()).toBe(
      'Não foi possível usar esta imagem: o arquivo não é uma imagem JPEG, PNG ou WebP. Envie outra.',
    )
    const cabecasAntes = cabecas.length
    await avancar(10_000)
    expect(cabecas.length).toBe(cabecasAntes)
  })

  it('capa em erro por falha sai do formulario com o alerta', async () => {
    respostaDoEstado = (id) => estado(id, 'erro', 'falha')
    renderForm()
    await enviarCapa()

    expect(capa()).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /fazer upload de imagem/i })).toBeInTheDocument()
    expect(alerta()?.textContent?.trim()).toBe(
      'Não foi possível usar esta imagem: houve uma falha no processamento. Envie a imagem de novo.',
    )
  })

  it('depois de recusada o salvar envia cover_image_url vazio', async () => {
    respostaDoEstado = (id) => estado(id, 'recusada', 'type')
    renderForm()
    await enviarCapa()
    await preencherESalvar()

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0][0].cover_image_url).toBe('')
    expect(onSubmit.mock.calls[0][0].cover_image_url).not.toBe(PUBLICA)
  })

  it('capa pronta troca a previa pela imagem da CDN sem alerta', async () => {
    respostaDoEstado = (id) => estado(id, 'pronta')
    renderForm()
    await enviarCapa()

    expect(capa()).toHaveAttribute('src', PUBLICA)
    expect(liberarBlob).toHaveBeenCalledWith('blob:capa')
    expect(alerta()).not.toBeInTheDocument()
    await preencherESalvar()
    expect(onSubmit.mock.calls[0][0].cover_image_url).toBe(PUBLICA)
  })

  it('capa com consulta 500 segue sem alerta e depois recusa', async () => {
    respostaDoEstado = (id, numero) => (numero === 1 ? json(500, { error: 'interno' }) : estado(id, 'recusada', 'size'))
    renderForm()
    await enviarCapa()

    expect(consultasDe('m-1')).toBe(1)
    expect(alerta()).not.toBeInTheDocument()
    expect(capa()).toHaveAttribute('src', 'blob:capa')

    await avancar(2000)
    expect(consultasDe('m-1')).toBe(2)
    expect(capa()).not.toBeInTheDocument()
    expect(alerta()?.textContent?.trim()).toBe(
      'Não foi possível usar esta imagem: o arquivo passa de 10 MB. Envie outra.',
    )
  })

  it('capa aos 120 s mostra a demora no alerta', async () => {
    renderForm()
    await enviarCapa()
    await avancar(119_999)
    expect(alerta()).not.toBeInTheDocument()

    await avancar(1)
    expect(alerta()?.textContent?.trim()).toBe(
      'A imagem está demorando para ficar pronta. Envie de novo ou tente mais tarde.',
    )
    const consultasAntes = consultas.length
    await avancar(10_000)
    expect(consultas.length).toBe(consultasAntes)
  })

  // Achado do the-judge: depois do aviso de demora a CDN ainda é vigiada; o 200 dela tira o aviso.
  it('capa que fica pronta depois da demora tira o aviso e mostra a imagem da CDN', async () => {
    statusDaCabeca = (numero) => (numero >= 126 ? 200 : 404)
    renderForm()
    await enviarCapa()
    await avancar(120_000)
    expect(alerta()?.textContent?.trim()).toBe(
      'A imagem está demorando para ficar pronta. Envie de novo ou tente mais tarde.',
    )
    expect(capa()).toHaveAttribute('src', 'blob:capa')

    await avancar(5000)
    expect(alerta()).not.toBeInTheDocument()
    expect(capa()).toHaveAttribute('src', PUBLICA)
    expect(liberarBlob).toHaveBeenCalledWith('blob:capa')
    const consultasAntes = consultas.length
    const cabecasAntes = cabecas.length
    await avancar(10_000)
    expect(consultas.length).toBe(consultasAntes)
    expect(cabecas.length).toBe(cabecasAntes)
  })

  it('remover a capa para a vigia', async () => {
    let tardia: (resposta: Response) => void = () => {}
    respostaDoEstado = () => new Promise<Response>((resolve) => (tardia = resolve))
    renderForm()
    await enviarCapa()
    expect(consultasDe('m-1')).toBe(1)

    fireEvent.click(screen.getByRole('button', { name: 'Remover capa' }))
    expect(capa()).not.toBeInTheDocument()
    const consultasAntes = consultas.length
    const cabecasAntes = cabecas.length
    await act(async () => {
      tardia(estado('m-1', 'recusada', 'type'))
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(consultas.length).toBe(consultasAntes)
    expect(cabecas.length).toBe(cabecasAntes)
    expect(alerta()).not.toBeInTheDocument()
  })

  // Extra: o aviso de demora é da imagem; tirar a imagem tira o aviso.
  it('remover a capa tira o aviso de demora', async () => {
    renderForm()
    await enviarCapa()
    await avancar(120_000)
    expect(alerta()).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Remover capa' }))
    expect(alerta()).not.toBeInTheDocument()
  })

  it('alterar a capa para a vigia da anterior', async () => {
    const tardias: Record<string, (resposta: Response) => void> = {}
    respostaDoEstado = (id) =>
      id === 'm-1' ? new Promise<Response>((resolve) => (tardias[id] = resolve)) : estado(id, 'processando')
    criarBlob.mockReturnValueOnce('blob:a').mockReturnValueOnce('blob:b')
    renderForm()
    await enviarCapa(0, 'a.png')
    expect(capa()).toHaveAttribute('src', 'blob:a')

    screen.getByRole('button', { name: 'Alterar' })
    await enviarCapa(1, 'b.png')
    expect(capa()).toHaveAttribute('src', 'blob:b')

    await act(async () => {
      tardias['m-1'](estado('m-1', 'recusada', 'type'))
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(consultasDe('m-1')).toBe(1)
    expect(capa()).toHaveAttribute('src', 'blob:b')
    expect(alerta()).not.toBeInTheDocument()
  })

  it('sair do formulario para a vigia da capa', async () => {
    const { unmount } = renderForm()
    await enviarCapa()
    expect(consultasDe('m-1')).toBe(1)

    unmount()
    expect(vi.getTimerCount()).toBe(0)
    const consultasAntes = consultas.length
    const cabecasAntes = cabecas.length
    await avancar(10_000)
    expect(consultas.length).toBe(consultasAntes)
    expect(cabecas.length).toBe(cabecasAntes)
  })

  // imagem-recusada-com-aviso S2: o post não é publicado com a capa recusada.
  const FRASE_DA_CAPA = 'A capa deste post não pôde ser usada. Troque a capa antes de publicar.'

  async function preencher() {
    fireEvent.change(screen.getByLabelText(/título do post/i), { target: { value: 'Novo Título Legal' } })
    fireEvent.change(screen.getByLabelText(/resumo \(excerpt\)/i), {
      target: { value: 'Este é um excelente resumo com mais de dez caracteres.' },
    })
    fireEvent.change(screen.getByPlaceholderText(/digite o conteúdo em markdown/i), {
      target: { value: 'Este é o conteúdo do post que precisa ter mais de vinte caracteres.' },
    })
  }

  const comCapa = (url: string): Post => ({
    id: 'post-1',
    title: 'Novo Título Legal',
    slug: 'novo-titulo-legal',
    excerpt: 'Este é um excelente resumo com mais de dez caracteres.',
    content_md: 'Este é o conteúdo do post que precisa ter mais de vinte caracteres.',
    cover_image_url: url,
    status: 'DRAFT',
    author_id: 'sub-ana',
    created_at: '2026-10-01T12:00:00Z',
    updated_at: '2026-10-01T12:00:00Z',
  })

  it('salvar e publicar com capa recusada ou em erro nao chama a API', async () => {
    for (const url of [PUBLICA, PUBLICA_2]) {
      onSubmit.mockClear()
      fetchMock.mockClear()
      registerRefusedImageUrl(url)
      const { unmount } = render(
        <PostForm initialData={comCapa(url)} onSubmit={onSubmit} isLoading={false} podeEnviarImagem podePublicar />,
      )
      fireEvent.click(screen.getByRole('button', { name: /salvar e publicar/i }))
      await avancar(50)

      expect(onSubmit).not.toHaveBeenCalled()
      expect(fetchMock).not.toHaveBeenCalled()
      expect(alerta()?.textContent?.trim()).toBe(FRASE_DA_CAPA)
      unmount()
    }
  })

  it('estado recusado durante a espera de publicar cancela a publicacao', async () => {
    for (const final of [
      ['recusada', 'type'],
      ['erro', 'falha'],
    ]) {
      onSubmit.mockClear()
      xhrs = []
      let n = 0
      respostaDoEstado = (id) => (++n < 2 ? estado(id, 'processando') : estado(id, final[0], final[1]))
      const { unmount } = renderForm()
      await enviarCapa()
      await preencher()
      fireEvent.click(screen.getByRole('button', { name: /salvar e publicar/i }))
      await avancar(50)
      expect(onSubmit).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: /publicando/i })).toBeInTheDocument()

      await avancar(2000)

      expect(onSubmit).not.toHaveBeenCalled()
      expect(alerta()?.textContent?.trim()).toBe(FRASE_DA_CAPA)
      expect(screen.getByRole('button', { name: /salvar e publicar/i })).toBeInTheDocument()
      expect(document.querySelector('form')).not.toHaveAttribute('aria-busy')
      unmount()
      clearSessionImageUrls()
    }
  })

  it('salvar rascunho com capa em processando nao espera a capa', async () => {
    renderForm()
    await enviarCapa()
    const cabecasAntes = cabecas.length

    await preencherESalvar()

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(cabecas.length).toBe(cabecasAntes)
  })

  it('salvar rascunho com capa recusada segue sem bloquear', async () => {
    registerRefusedImageUrl(PUBLICA)
    render(<PostForm initialData={comCapa(PUBLICA)} onSubmit={onSubmit} isLoading={false} podeEnviarImagem podePublicar />)

    fireEvent.click(screen.getByRole('button', { name: /salvar post/i }))
    await avancar(50)

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(FRASE_DA_CAPA)).not.toBeInTheDocument()
  })

  it('capa salva que nao carrega mostra o motivo', async () => {
    respostaDoEstado = (id) => estado(id, 'recusada', 'size')
    const post: Post = {
      id: 'p-1',
      title: 'Titulo',
      slug: 'titulo',
      excerpt: 'Resumo',
      cover_image_url: 'https://cdn.example/optimized/conta-1/abc123.webp',
      status: 'DRAFT',
      author_id: 'a-1',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    }
    render(<PostForm initialData={post} onSubmit={onSubmit} isLoading={false} podeEnviarImagem podePublicar />)
    fireEvent.error(screen.getByRole('img', { name: 'Capa do post' }))
    await avancar(0)

    expect(consultas).toEqual(['abc123'])
    expect(
      screen.getByRole('img', { name: 'A imagem não pôde ser usada: o arquivo passa de 10 MB. Troque a imagem.' }),
    ).toBeInTheDocument()
    expect(capa()).not.toBeInTheDocument()
  })
})
