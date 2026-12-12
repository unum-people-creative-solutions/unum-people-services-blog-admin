import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'

import { usePreviaLocal } from './usePreviaLocal'
import { useAuthStore } from '@/store/useAuthStore'
import { MENSAGEM_DEMORA } from '@/lib/estadoDaImagem'

// imagem-recusada-com-aviso S1 (AC 1, 2, 4, 5, 6): a vigia da imagem recém-enviada. Só o fetch (a fronteira
// HTTP) é trocado: getEstadoDaImagem e fetchWithAuth são os reais, e o relógio é falso para os prazos.

const PUBLICA = 'https://cdn.example/optimized/conta-1/m-1.webp'
const PUBLICA_2 = 'https://cdn.example/optimized/conta-1/m-2.webp'

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })
const estado = (id: string, status: string, motivo?: string) => json(200, { id, status, ...(motivo ? { motivo } : {}) })

const fetchMock = vi.fn()
let cabecas: string[]
let consultas: string[]
let statusDaCabeca: (numero: number) => number
let respostaDoEstado: (id: string, numero: number) => Response | Promise<Response>
let criarBlob: MockInstance
let liberarBlob: MockInstance

const arquivo = () => new File(['abc'], 'capa.png', { type: 'image/png' })
const consultasDe = (id: string) => consultas.filter((c) => c === id).length
const avancar = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

function montar() {
  const aoFalhar = vi.fn()
  const aoFicarPronta = vi.fn()
  const vista = renderHook(() => usePreviaLocal({ aoFalhar, aoFicarPronta }))
  return { ...vista, aoFalhar, aoFicarPronta }
}

describe('vigia da imagem', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    cabecas = []
    consultas = []
    statusDaCabeca = () => 404
    respostaDoEstado = (id) => estado(id, 'processando')
    fetchMock.mockReset()
    fetchMock.mockImplementation((url: unknown, init: RequestInit = {}) => {
      const alvo = String(url)
      if (init.method === 'HEAD') {
        cabecas.push(alvo)
        return Promise.resolve(new Response(null, { status: statusDaCabeca(cabecas.length) }))
      }
      const rota = /\/admin\/blog\/media\/([^/]+)$/.exec(alvo)
      if (rota) {
        consultas.push(rota[1])
        return Promise.resolve(respostaDoEstado(rota[1], consultasDe(rota[1])))
      }
      return Promise.reject(new Error(`fetch inesperado: ${alvo}`))
    })
    vi.stubGlobal('fetch', fetchMock)
    criarBlob = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:local-1')
    liberarBlob = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    useAuthStore.setState({ token: 'tok-1', activeTenantId: 'tenant-1' })
  })

  afterEach(() => {
    criarBlob.mockRestore()
    liberarBlob.mockRestore()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('consulta o estado de 2 em 2 s', async () => {
    const { result } = montar()
    act(() => result.current.definir(arquivo(), PUBLICA, 'm-1'))
    await avancar(0)
    expect(consultasDe('m-1')).toBe(1)

    await avancar(1999)
    expect(consultasDe('m-1')).toBe(1)
    await avancar(1)
    expect(consultasDe('m-1')).toBe(2)

    await avancar(1999)
    expect(consultasDe('m-1')).toBe(2)
    await avancar(1)
    expect(consultasDe('m-1')).toBe(3)
  })

  it('pronta para a vigia e solta a previa', async () => {
    respostaDoEstado = (id) => estado(id, 'pronta')
    const { result, aoFalhar } = montar()
    act(() => result.current.definir(arquivo(), PUBLICA, 'm-1'))
    await avancar(0)

    expect(result.current.previa).toBeNull()
    expect(liberarBlob).toHaveBeenCalledWith('blob:local-1')
    const consultasAntes = consultas.length
    const cabecasAntes = cabecas.length
    await avancar(10_000)
    expect(consultas.length).toBe(consultasAntes)
    expect(cabecas.length).toBe(cabecasAntes)
    expect(aoFalhar).not.toHaveBeenCalled()
  })

  it('200 da CDN para a consulta do estado', async () => {
    statusDaCabeca = (numero) => (numero >= 2 ? 200 : 404)
    const { result, aoFalhar } = montar()
    act(() => result.current.definir(arquivo(), PUBLICA, 'm-1'))
    await avancar(0)
    expect(result.current.previa).toBe('blob:local-1')

    await avancar(1000)
    expect(cabecas).toEqual([PUBLICA, PUBLICA])
    expect(result.current.previa).toBeNull()
    expect(liberarBlob).toHaveBeenCalledWith('blob:local-1')
    // A consulta do estado estava rodando (a de 2 s ainda não tinha saído) e parou com o 200.
    expect(consultasDe('m-1')).toBe(1)
    await avancar(10_000)
    expect(consultasDe('m-1')).toBe(1)
    expect(aoFalhar).not.toHaveBeenCalled()
  })

  it('recusada para tudo, solta a previa e entrega o motivo', async () => {
    respostaDoEstado = (id) => estado(id, 'recusada', 'type')
    const { result, aoFalhar } = montar()
    act(() => result.current.definir(arquivo(), PUBLICA, 'm-1'))
    await avancar(0)

    expect(result.current.previa).toBeNull()
    expect(liberarBlob).toHaveBeenCalledWith('blob:local-1')
    expect(aoFalhar).toHaveBeenCalledTimes(1)
    expect(aoFalhar).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: 'recusada',
        motivo: 'type',
        mensagem: 'Não foi possível usar esta imagem: o arquivo não é uma imagem JPEG, PNG ou WebP. Envie outra.',
      }),
    )
    const consultasAntes = consultas.length
    const cabecasAntes = cabecas.length
    await avancar(10_000)
    expect(consultas.length).toBe(consultasAntes)
    expect(cabecas.length).toBe(cabecasAntes)
    expect(aoFalhar).toHaveBeenCalledTimes(1)
  })

  it('erro para tudo, solta a previa e entrega o motivo', async () => {
    respostaDoEstado = (id) => estado(id, 'erro', 'falha')
    const { result, aoFalhar } = montar()
    act(() => result.current.definir(arquivo(), PUBLICA, 'm-1'))
    await avancar(0)

    expect(result.current.previa).toBeNull()
    expect(liberarBlob).toHaveBeenCalledWith('blob:local-1')
    expect(aoFalhar).toHaveBeenCalledTimes(1)
    expect(aoFalhar).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: 'erro',
        motivo: 'falha',
        mensagem: 'Não foi possível usar esta imagem: houve uma falha no processamento. Envie a imagem de novo.',
      }),
    )
    const consultasAntes = consultas.length
    const cabecasAntes = cabecas.length
    await avancar(10_000)
    expect(consultas.length).toBe(consultasAntes)
    expect(cabecas.length).toBe(cabecasAntes)
  })

  it('consulta que falha por rede segue no proximo intervalo sem erro', async () => {
    respostaDoEstado = (id, numero) => (numero === 1 ? Promise.reject(new TypeError('Failed to fetch')) : estado(id, 'processando'))
    const { result, aoFalhar } = montar()
    act(() => result.current.definir(arquivo(), PUBLICA, 'm-1'))
    await avancar(0)
    expect(consultasDe('m-1')).toBe(1)

    await avancar(1999)
    expect(consultasDe('m-1')).toBe(1)
    await avancar(1)
    expect(consultasDe('m-1')).toBe(2)
    expect(aoFalhar).not.toHaveBeenCalled()
    expect(result.current.previa).toBe('blob:local-1')
  })

  it('consulta com 500 segue no proximo intervalo sem erro', async () => {
    respostaDoEstado = (id, numero) => (numero === 1 ? json(500, { error: 'interno' }) : estado(id, 'processando'))
    const { result, aoFalhar } = montar()
    act(() => result.current.definir(arquivo(), PUBLICA, 'm-1'))
    await avancar(0)
    expect(consultasDe('m-1')).toBe(1)

    await avancar(1999)
    expect(consultasDe('m-1')).toBe(1)
    await avancar(1)
    expect(consultasDe('m-1')).toBe(2)
    expect(aoFalhar).not.toHaveBeenCalled()
    expect(result.current.previa).toBe('blob:local-1')
  })

  it('aos 120 s em processando para e avisa a demora', async () => {
    const { result, aoFalhar } = montar()
    act(() => result.current.definir(arquivo(), PUBLICA, 'm-1'))
    await avancar(119_999)
    expect(aoFalhar).not.toHaveBeenCalled()
    expect(consultasDe('m-1')).toBe(60)

    await avancar(1)
    expect(aoFalhar).toHaveBeenCalledTimes(1)
    expect(aoFalhar).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'demora', mensagem: MENSAGEM_DEMORA }))
    expect(MENSAGEM_DEMORA).toBe('A imagem está demorando para ficar pronta. Envie de novo ou tente mais tarde.')
    expect(consultasDe('m-1')).toBe(60)
    await avancar(10_000)
    expect(consultasDe('m-1')).toBe(60)
    expect(aoFalhar).toHaveBeenCalledTimes(1)
  })

  // Achado do the-judge: o prazo de 120 s só para a consulta do estado; a vigia da CDN segue, para a prévia
  // voltar à `public_url` e o aviso de demora sair quando a imagem ficar pronta.
  it('depois do aviso de demora a vigia da CDN segue e o 200 solta a previa', async () => {
    statusDaCabeca = (numero) => (numero >= 126 ? 200 : 404)
    const { result, aoFalhar, aoFicarPronta } = montar()
    act(() => result.current.definir(arquivo(), PUBLICA, 'm-1'))
    await avancar(120_000)
    expect(aoFalhar).toHaveBeenCalledTimes(1)
    expect(aoFalhar).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'demora', mensagem: MENSAGEM_DEMORA }))
    expect(result.current.previa).toBe('blob:local-1')
    expect(aoFicarPronta).not.toHaveBeenCalled()

    const cabecasNoPrazo = cabecas.length
    await avancar(3000)
    expect(cabecas.length).toBe(cabecasNoPrazo + 3)
    expect(result.current.previa).toBe('blob:local-1')

    await avancar(2000)
    expect(cabecas.length).toBe(126)
    expect(result.current.previa).toBeNull()
    expect(liberarBlob).toHaveBeenCalledWith('blob:local-1')
    expect(aoFicarPronta).toHaveBeenCalledTimes(1)
    expect(aoFalhar).toHaveBeenCalledTimes(1)
    expect(consultasDe('m-1')).toBe(60)

    await avancar(10_000)
    expect(cabecas.length).toBe(126)
    expect(consultasDe('m-1')).toBe(60)
  })

  it('consulta em voo no prazo que volta processando nao agenda outra', async () => {
    let tardia: (resposta: Response) => void = () => {}
    respostaDoEstado = (id, numero) =>
      numero === 60 ? new Promise<Response>((resolve) => (tardia = resolve)) : estado(id, 'processando')
    const { result, aoFalhar } = montar()
    act(() => result.current.definir(arquivo(), PUBLICA, 'm-1'))
    await avancar(120_000)
    expect(aoFalhar).toHaveBeenCalledTimes(1)
    expect(consultasDe('m-1')).toBe(60)

    await act(async () => {
      tardia(estado('m-1', 'processando'))
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(consultasDe('m-1')).toBe(60)
    expect(aoFalhar).toHaveBeenCalledTimes(1)
  })

  it('recusada que chega depois do aviso de demora ainda tira a imagem', async () => {
    let tardia: (resposta: Response) => void = () => {}
    respostaDoEstado = (id, numero) =>
      numero === 60 ? new Promise<Response>((resolve) => (tardia = resolve)) : estado(id, 'processando')
    const { result, aoFalhar } = montar()
    act(() => result.current.definir(arquivo(), PUBLICA, 'm-1'))
    await avancar(120_000)
    expect(aoFalhar).toHaveBeenCalledTimes(1)

    await act(async () => {
      tardia(estado('m-1', 'recusada', 'size'))
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(aoFalhar).toHaveBeenCalledTimes(2)
    expect(aoFalhar).toHaveBeenLastCalledWith(expect.objectContaining({ tipo: 'recusada', motivo: 'size' }))
    expect(result.current.previa).toBeNull()
    const cabecasAntes = cabecas.length
    await avancar(10_000)
    expect(cabecas.length).toBe(cabecasAntes)
  })

  it('sair da tela para a vigia sem timer pendente', async () => {
    let tardia: (resposta: Response) => void = () => {}
    respostaDoEstado = () => new Promise<Response>((resolve) => (tardia = resolve))
    const { result, unmount, aoFalhar } = montar()
    act(() => result.current.definir(arquivo(), PUBLICA, 'm-1'))
    await avancar(0)
    expect(consultasDe('m-1')).toBe(1)

    unmount()
    expect(vi.getTimerCount()).toBe(0)
    const consultasAntes = consultas.length
    const cabecasAntes = cabecas.length
    await act(async () => {
      tardia(estado('m-1', 'recusada', 'size'))
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(consultas.length).toBe(consultasAntes)
    expect(cabecas.length).toBe(cabecasAntes)
    expect(aoFalhar).not.toHaveBeenCalled()
  })

  it('trocar a imagem para a vigia antiga e ignora a resposta tardia dela', async () => {
    const tardias: Record<string, (resposta: Response) => void> = {}
    respostaDoEstado = (id) =>
      id === 'm-1' ? new Promise<Response>((resolve) => (tardias[id] = resolve)) : estado(id, 'processando')
    criarBlob.mockReturnValueOnce('blob:a').mockReturnValueOnce('blob:b')
    const { result, aoFalhar } = montar()
    act(() => result.current.definir(arquivo(), PUBLICA, 'm-1'))
    await avancar(0)
    expect(consultasDe('m-1')).toBe(1)

    const cabecasDeM1 = cabecas.filter((c) => c === PUBLICA).length
    act(() => result.current.definir(arquivo(), PUBLICA_2, 'm-2'))
    await avancar(0)
    expect(liberarBlob).toHaveBeenCalledWith('blob:a')
    expect(result.current.previa).toBe('blob:b')

    await act(async () => {
      tardias['m-1'](estado('m-1', 'recusada', 'type'))
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(consultasDe('m-1')).toBe(1)
    expect(consultasDe('m-2')).toBeGreaterThan(1)
    expect(aoFalhar).not.toHaveBeenCalled()
    expect(result.current.previa).toBe('blob:b')
    expect(liberarBlob).not.toHaveBeenCalledWith('blob:b')
    expect(cabecas.filter((c) => c === PUBLICA).length).toBe(cabecasDeM1)
  })

  it('soltar a imagem para a vigia sem consulta pendente', async () => {
    let tardia: (resposta: Response) => void = () => {}
    respostaDoEstado = () => new Promise<Response>((resolve) => (tardia = resolve))
    const { result, aoFalhar } = montar()
    act(() => result.current.definir(arquivo(), PUBLICA, 'm-1'))
    await avancar(0)

    expect(consultasDe('m-1')).toBe(1)
    act(() => result.current.soltar())
    expect(vi.getTimerCount()).toBe(0)
    expect(result.current.previa).toBeNull()
    const consultasAntes = consultas.length
    const cabecasAntes = cabecas.length
    await act(async () => {
      tardia(estado('m-1', 'recusada', 'size'))
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(consultas.length).toBe(consultasAntes)
    expect(cabecas.length).toBe(cabecasAntes)
    expect(aoFalhar).not.toHaveBeenCalled()
  })

  it('sem media_id so a vigia da CDN segue', async () => {
    statusDaCabeca = (numero) => (numero >= 4 ? 200 : 404)
    const { result, aoFalhar } = montar()
    act(() => result.current.definir(arquivo(), PUBLICA))
    await avancar(2500)
    expect(cabecas.length).toBe(3)
    expect(result.current.previa).toBe('blob:local-1')

    await avancar(500)
    expect(cabecas.length).toBe(4)
    expect(result.current.previa).toBeNull()
    expect(consultas).toEqual([])
    expect(aoFalhar).not.toHaveBeenCalled()
    await avancar(200_000)
    expect(consultas).toEqual([])
  })
})
