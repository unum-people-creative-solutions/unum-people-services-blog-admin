import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import ConfiguracoesPage from './page'
import type { MeusAcessos } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'

// imagem-recusada-com-aviso S1: o logo enviado que a API recusa sai do campo com o motivo. Só o fetch
// (a fronteira HTTP) é trocado: configApi, blogApi, fetchWithAuth, usePreviaLocal e a vigia são os reais.
// A tela abre com o relógio real; o envio e os prazos rodam com o relógio falso.

vi.mock('next/navigation', () => ({ usePathname: () => '/configuracoes' }))
vi.mock('@/lib/pkce', () => ({ logoutFromHostedUI: vi.fn(), redirectToHostedUI: vi.fn() }))
vi.mock('@/components/TenantSwitcher', () => ({ default: () => <div>Empresa</div> }))

const URL_DO_ENVIO = 'https://s3.example/up/logo.png'
const PUBLICA = 'https://cdn.example/optimized/conta-1/m-1.webp'
const PUBLICA_2 = 'https://cdn.example/optimized/conta-1/m-2.webp'

const acessos: MeusAcessos = {
  tenant_id: 'tenant-1',
  operador: false,
  ferramentas: [
    { id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p', nome: 'P', sistema: false, implicito: false }, permissoes: ['blog.post.ver', 'blog.config.gerir'] },
  ],
}

const config = {
  comentarios_modo: 'desligados',
  comentarios_novos: 0,
  endereco: 'meu-blog.unumblog.app',
  gratuito: true,
  imagens_usadas_bytes: 0,
  titulo: 'Meu Blog',
  descricao: 'Receitas simples',
  logo_url: '',
  contato: null,
}

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })
const estado = (id: string, status: string, motivo?: string) => json(200, { id, status, ...(motivo ? { motivo } : {}) })

const fetchMock = vi.fn()
let cabecas: string[]
let consultas: string[]
let statusDaCabeca: (numero: number) => number
let puts: Record<string, unknown>[]
let publicas: string[]
let respostaDoEstado: (id: string, numero: number) => Response | Promise<Response>
let criarBlob: MockInstance
let liberarBlob: MockInstance
let logoSalvo: string

const caminho = (url: unknown) => String(url).replace(/^https?:\/\/localhost:3000/, '')
const consultasDe = (id: string) => consultas.filter((c) => c === id).length
const avancar = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
const logo = () => screen.getByRole('group', { name: 'Logo' })
const previa = () => within(logo()).queryByRole('img', { name: 'Prévia do logo' })
const removerLogo = () => within(logo()).queryByRole('button', { name: 'Remover logo' })
const alertaDoLogo = () => within(logo()).queryByRole('alert')

// Abre a tela com o relógio real e liga o relógio falso depois de a configuração chegar.
async function abrirAparencia() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  })
  const vista = render(
    <QueryClientProvider client={client}>
      <ConfiguracoesPage />
    </QueryClientProvider>,
  )
  await screen.findByRole('form', { name: 'Aparência' })
  vi.useFakeTimers()
  return vista
}

async function escolherLogo(nome = 'logo.png') {
  fireEvent.change(screen.getByLabelText('Escolher logo'), {
    target: { files: [new File(['abc'], nome, { type: 'image/png' })] },
  })
  await avancar(0)
}

async function salvar() {
  fireEvent.click(screen.getByRole('button', { name: 'Salvar aparência' }))
  await avancar(50)
}

describe('Aparência - logo recusado', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    cabecas = []
    consultas = []
    statusDaCabeca = () => 404
    puts = []
    publicas = [PUBLICA, PUBLICA_2]
    logoSalvo = ''
    respostaDoEstado = (id) => estado(id, 'processando')
    let presigns = 0
    fetchMock.mockImplementation(async (url: unknown, init: RequestInit = {}) => {
      const alvo = caminho(url)
      if (init.method === 'HEAD') {
        cabecas.push(alvo)
        return new Response(null, { status: statusDaCabeca(cabecas.length) })
      }
      if (alvo === '/me/acessos') return json(200, acessos)
      if (alvo === '/admin/blog/config' && (init.method ?? 'GET') === 'GET') return json(200, { ...config, logo_url: logoSalvo })
      if (alvo === '/admin/blog/config' && init.method === 'PUT') {
        const corpo = JSON.parse(init.body as string) as Record<string, unknown>
        puts.push(corpo)
        return json(200, { ...config, ...corpo })
      }
      if (alvo === '/admin/blog/media/upload-url') {
        const n = presigns++
        return json(200, { upload_url: URL_DO_ENVIO, public_url: publicas[n], media_id: `m-${n + 1}` })
      }
      if (alvo === URL_DO_ENVIO) return new Response(null, { status: 200 })
      const rota = /^\/admin\/blog\/media\/([^/]+)$/.exec(alvo)
      if (rota) {
        consultas.push(rota[1])
        return respostaDoEstado(rota[1], consultasDe(rota[1]))
      }
      return json(404, { error: 'nao_encontrado' })
    })
    vi.stubGlobal('fetch', fetchMock)
    criarBlob = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:logo-local')
    liberarBlob = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
  })

  afterEach(() => {
    cleanup()
    criarBlob.mockRestore()
    liberarBlob.mockRestore()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('logo recusado por size sai do campo com o alerta', async () => {
    respostaDoEstado = (id) => estado(id, 'recusada', 'size')
    await abrirAparencia()
    await escolherLogo()

    expect(previa()).not.toBeInTheDocument()
    expect(removerLogo()).not.toBeInTheDocument()
    expect(liberarBlob).toHaveBeenCalledWith('blob:logo-local')
    expect(alertaDoLogo()?.textContent?.trim()).toBe(
      'Não foi possível usar esta imagem: o arquivo passa de 10 MB. Envie outra.',
    )
    const cabecasAntes = cabecas.length
    await avancar(10_000)
    expect(cabecas.length).toBe(cabecasAntes)
  })

  it('logo em erro por falha sai do campo com o alerta', async () => {
    respostaDoEstado = (id) => estado(id, 'erro', 'falha')
    await abrirAparencia()
    await escolherLogo()

    expect(previa()).not.toBeInTheDocument()
    expect(removerLogo()).not.toBeInTheDocument()
    expect(alertaDoLogo()?.textContent?.trim()).toBe(
      'Não foi possível usar esta imagem: houve uma falha no processamento. Envie a imagem de novo.',
    )
  })

  it('depois de recusado o salvar envia logo_url vazio', async () => {
    respostaDoEstado = (id) => estado(id, 'recusada', 'size')
    await abrirAparencia()
    await escolherLogo()
    await salvar()

    expect(puts).toHaveLength(1)
    expect(puts[0].logo_url).toBe('')
    expect(puts[0].logo_url).not.toBe(PUBLICA)
  })

  it('logo pronto troca a previa pela imagem da CDN sem alerta', async () => {
    respostaDoEstado = (id) => estado(id, 'pronta')
    await abrirAparencia()
    await escolherLogo()

    expect(previa()).toHaveAttribute('src', PUBLICA)
    expect(liberarBlob).toHaveBeenCalledWith('blob:logo-local')
    expect(alertaDoLogo()).not.toBeInTheDocument()
  })

  it('logo aos 120 s mostra a demora no alerta', async () => {
    await abrirAparencia()
    await escolherLogo()
    await avancar(119_999)
    expect(alertaDoLogo()).not.toBeInTheDocument()

    await avancar(1)
    expect(alertaDoLogo()?.textContent?.trim()).toBe(
      'A imagem está demorando para ficar pronta. Envie de novo ou tente mais tarde.',
    )
    const consultasAntes = consultas.length
    await avancar(10_000)
    expect(consultas.length).toBe(consultasAntes)
  })

  // Achado do the-judge: depois do aviso de demora a CDN ainda é vigiada; o 200 dela tira o aviso.
  it('logo que fica pronto depois da demora tira o aviso e mostra a imagem da CDN', async () => {
    statusDaCabeca = (numero) => (numero >= 126 ? 200 : 404)
    await abrirAparencia()
    await escolherLogo()
    await avancar(120_000)
    expect(alertaDoLogo()?.textContent?.trim()).toBe(
      'A imagem está demorando para ficar pronta. Envie de novo ou tente mais tarde.',
    )
    expect(previa()).toHaveAttribute('src', 'blob:logo-local')

    await avancar(5000)
    expect(alertaDoLogo()).not.toBeInTheDocument()
    expect(previa()).toHaveAttribute('src', PUBLICA)
    expect(liberarBlob).toHaveBeenCalledWith('blob:logo-local')
    const consultasAntes = consultas.length
    const cabecasAntes = cabecas.length
    await avancar(10_000)
    expect(consultas.length).toBe(consultasAntes)
    expect(cabecas.length).toBe(cabecasAntes)
  })

  it('remover o logo para a vigia', async () => {
    let tardia: (resposta: Response) => void = () => {}
    respostaDoEstado = () => new Promise<Response>((resolve) => (tardia = resolve))
    await abrirAparencia()
    await escolherLogo()
    expect(consultasDe('m-1')).toBe(1)

    fireEvent.click(removerLogo()!)
    expect(previa()).not.toBeInTheDocument()
    const consultasAntes = consultas.length
    const cabecasAntes = cabecas.length
    await act(async () => {
      tardia(estado('m-1', 'recusada', 'size'))
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(consultas.length).toBe(consultasAntes)
    expect(cabecas.length).toBe(cabecasAntes)
    expect(alertaDoLogo()).not.toBeInTheDocument()
  })

  it('trocar o logo para a vigia do anterior', async () => {
    const tardias: Record<string, (resposta: Response) => void> = {}
    respostaDoEstado = (id) =>
      id === 'm-1' ? new Promise<Response>((resolve) => (tardias[id] = resolve)) : estado(id, 'processando')
    criarBlob.mockReturnValueOnce('blob:a').mockReturnValueOnce('blob:b')
    await abrirAparencia()
    await escolherLogo('a.png')
    expect(previa()).toHaveAttribute('src', 'blob:a')
    await escolherLogo('b.png')
    expect(previa()).toHaveAttribute('src', 'blob:b')

    await act(async () => {
      tardias['m-1'](estado('m-1', 'recusada', 'type'))
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(consultasDe('m-1')).toBe(1)
    expect(previa()).toHaveAttribute('src', 'blob:b')
    expect(alertaDoLogo()).not.toBeInTheDocument()
  })

  it('sair da tela para a vigia do logo', async () => {
    await abrirAparencia()
    await escolherLogo()
    expect(consultasDe('m-1')).toBe(1)

    cleanup()
    expect(vi.getTimerCount()).toBe(0)
    const consultasAntes = consultas.length
    const cabecasAntes = cabecas.length
    await avancar(10_000)
    expect(consultas.length).toBe(consultasAntes)
    expect(cabecas.length).toBe(cabecasAntes)
  })

  it('logo salvo que nao carrega mostra o motivo', async () => {
    logoSalvo = 'https://cdn.example/optimized/conta-1/logo1.webp'
    respostaDoEstado = (id) => estado(id, 'recusada', 'pixels')
    await abrirAparencia()
    fireEvent.error(previa()!)
    await avancar(0)

    expect(consultas).toEqual(['logo1'])
    expect(
      within(logo()).getByRole('img', {
        name: 'A imagem não pôde ser usada: a imagem passa de 25 megapixels. Troque a imagem.',
      }),
    ).toBeInTheDocument()
    expect(previa()).not.toBeInTheDocument()
  })
})
