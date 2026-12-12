import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'

import NewPostPage from './new/page'
import { acessosApi, blogApi } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'
import { RASCUNHO, acessos, comQuery, json, pendente, semResposta, stubIa, tokenCom, type Rotas } from './editor.ia.helpers'

// spec: blog-ia-no-post (painel), S1 critérios 4 a 15 — a janela "Escrever com IA".

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ id: 'post-1' }),
  usePathname: () => '/posts/post-1/edit',
}))

vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...real,
    acessosApi: { get: vi.fn() },
    blogApi: { getPost: vi.fn(), createPost: vi.fn(), updatePost: vi.fn(), publishPost: vi.fn() },
  }
})

const FALHA = 'A IA não conseguiu escrever agora. Tente de novo.'
const TEMA = 'Dicas para dormir melhor'
const PERGUNTA = 'Substituir o que já está escrito?'

const campo = {
  titulo: () => document.getElementById('title-input') as HTMLInputElement,
  resumo: () => document.getElementById('excerpt-input') as HTMLTextAreaElement,
  texto: () => document.getElementById('content-textarea') as HTMLTextAreaElement,
  metaTitulo: () => screen.getByPlaceholderText('Fallback: Título do post') as HTMLInputElement,
  metaDescricao: () => screen.getByPlaceholderText('Fallback: Resumo do post') as HTMLTextAreaElement,
}

function valores() {
  return {
    titulo: campo.titulo().value,
    resumo: campo.resumo().value,
    texto: campo.texto().value,
    metaTitulo: campo.metaTitulo().value,
    metaDescricao: campo.metaDescricao().value,
  }
}

const VAZIO = { titulo: '', resumo: '', texto: '', metaTitulo: '', metaDescricao: '' }
const DO_RASCUNHO = {
  titulo: RASCUNHO.title,
  resumo: RASCUNHO.excerpt,
  texto: RASCUNHO.content_md,
  metaTitulo: RASCUNHO.seo.meta_title,
  metaDescricao: RASCUNHO.seo.meta_description,
}

function preencher(parte: Partial<Record<'titulo' | 'resumo' | 'texto' | 'metaTitulo' | 'metaDescricao', string>>) {
  for (const [nome, valor] of Object.entries(parte)) {
    fireEvent.change(campo[nome as keyof typeof campo](), { target: { value: valor } })
  }
}

async function abrirEditor(rotas: Rotas) {
  vi.mocked(acessosApi.get).mockResolvedValue(acessos(['blog.post.ver', 'blog.post.criar']))
  const ia = stubIa({ situacao: json(200, { disponivel: true }), ...rotas })
  comQuery(<NewPostPage />)
  await screen.findByRole('button', { name: 'Escrever com IA' })
  return ia
}

async function abrirJanela() {
  fireEvent.click(await screen.findByRole('button', { name: 'Escrever com IA' }))
  return screen.findByRole('dialog')
}

const tema = () => screen.getByLabelText('Sobre o que é o post?')
const palavras = () => screen.getByLabelText('Palavras-chave')
const botaoEscrever = () => screen.getByRole('button', { name: 'Escrever' })

function pedir(texto: string, chaves?: string) {
  fireEvent.change(tema(), { target: { value: texto } })
  if (chaves !== undefined) fireEvent.change(palavras(), { target: { value: chaves } })
  fireEvent.click(botaoEscrever())
}

describe('Escrever com IA: a janela', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: tokenCom('sub-ana'), activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    vi.mocked(blogApi.createPost).mockResolvedValue({} as never)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('C11: usar "Escrever com IA" abre uma janela com os dois campos e os botões Escrever e Cancelar', async () => {
    await abrirEditor({})
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    const janela = await abrirJanela()

    expect(within(janela).getByLabelText('Sobre o que é o post?')).toBeInTheDocument()
    expect(within(janela).getByLabelText('Palavras-chave')).toBeInTheDocument()
    expect(within(janela).getByRole('button', { name: 'Escrever' })).toBeEnabled()
    expect(within(janela).getByRole('button', { name: 'Cancelar' })).toBeEnabled()
  })

  describe('tema', () => {
    it.each([
      ['9 caracteres', 'abcdefghi'],
      ['301 caracteres', 'a'.repeat(301)],
      ['9 caracteres entre espaços nas pontas', '  abcdefghi  '],
      ['sem nenhuma letra', '1234567890'],
    ])('C12: tema com %s mostra a mensagem e não chama /admin/blog/ia/rascunho', async (_nome, texto) => {
      const ia = await abrirEditor({ rascunho: json(200, RASCUNHO) })
      await abrirJanela()

      pedir(texto)

      expect(await screen.findByText('Descreva o tema com 10 a 300 caracteres.')).toBeInTheDocument()
      expect(ia.de('/admin/blog/ia/rascunho')).toHaveLength(0)
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })

    it.each([
      ['10 caracteres', 'abcdefghij', 'abcdefghij'],
      ['300 caracteres', 'a'.repeat(300), 'a'.repeat(300)],
      ['10 caracteres entre espaços nas pontas', '  abcdefghij  ', 'abcdefghij'],
    ])('C13: tema com %s é aceito e vai sem os espaços das pontas', async (_nome, digitado, enviado) => {
      const ia = await abrirEditor({ rascunho: pendente().resposta })
      await abrirJanela()

      pedir(digitado)

      await waitFor(() => expect(ia.de('/admin/blog/ia/rascunho', 'POST')).toHaveLength(1))
      expect(screen.queryByText('Descreva o tema com 10 a 300 caracteres.')).not.toBeInTheDocument()
      expect(ia.de('/admin/blog/ia/rascunho')[0].corpo?.tema).toBe(enviado)
    })
  })

  describe('palavras-chave', () => {
    it('C14: seis palavras-chave mostram a mensagem e não chamam /admin/blog/ia/rascunho', async () => {
      const ia = await abrirEditor({ rascunho: json(200, RASCUNHO) })
      await abrirJanela()

      pedir(TEMA, 'a, b, c, d, e, f')

      expect(await screen.findByText('Use até 5 palavras-chave.')).toBeInTheDocument()
      expect(ia.de('/admin/blog/ia/rascunho')).toHaveLength(0)
    })

    it.each([
      ['cinco palavras', 'a, b, c, d, e', ['a', 'b', 'c', 'd', 'e']],
      ['cinco com vírgula sobrando no fim', 'a, b, c, d, e,', ['a', 'b', 'c', 'd', 'e']],
      ['espaços nas pontas de cada uma', '  sono ,rotina  ', ['sono', 'rotina']],
      ['campo vazio', '', []],
    ])('C15: %s é aceito e o corpo leva a lista sem os espaços das pontas', async (_nome, digitado, lista) => {
      const ia = await abrirEditor({ rascunho: pendente().resposta })
      await abrirJanela()

      pedir(TEMA, digitado)

      await waitFor(() => expect(ia.de('/admin/blog/ia/rascunho', 'POST')).toHaveLength(1))
      expect(screen.queryByText('Use até 5 palavras-chave.')).not.toBeInTheDocument()
      expect(ia.de('/admin/blog/ia/rascunho')[0].corpo?.palavras_chave).toEqual(lista)
    })
  })

  it('C16: ao confirmar mostra "A IA está escrevendo…", desliga Escrever e dois cliques fazem uma só chamada POST com o corpo certo', async () => {
    const ia = await abrirEditor({ rascunho: pendente().resposta })
    await abrirJanela()

    fireEvent.change(tema(), { target: { value: TEMA } })
    fireEvent.change(palavras(), { target: { value: 'sono, rotina' } })
    const botao = botaoEscrever()
    fireEvent.click(botao)
    fireEvent.click(botao)

    expect(await screen.findByText('A IA está escrevendo…')).toBeInTheDocument()
    expect(botaoEscrever()).toBeDisabled()
    fireEvent.click(botaoEscrever())
    await act(async () => {})
    expect(ia.de('/admin/blog/ia/rascunho')).toHaveLength(1)
    const chamada = ia.de('/admin/blog/ia/rascunho')[0]
    expect(chamada.metodo).toBe('POST')
    expect(chamada.corpo).toEqual({ tema: TEMA, palavras_chave: ['sono', 'rotina'] })
  })

  it('C17: com o formulário vazio a resposta 200 preenche os cinco campos, fecha a janela e não pergunta nada', async () => {
    await abrirEditor({ rascunho: json(200, RASCUNHO) })
    await abrirJanela()

    pedir(TEMA)

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(valores()).toEqual(DO_RASCUNHO)
    expect(screen.queryByText(PERGUNTA)).not.toBeInTheDocument()
  })

  describe('formulário com algo escrito', () => {
    const ANTES = { titulo: 'Título antigo', resumo: 'Resumo antigo do post', texto: 'Texto antigo do post inteiro', metaTitulo: 'Meta antigo', metaDescricao: 'Descrição antiga' }

    it.each([
      ['só o título', { titulo: ANTES.titulo }],
      ['só o resumo', { resumo: ANTES.resumo }],
      ['só o texto', { texto: ANTES.texto }],
    ] as const)('C18: com %s preenchido, pergunta antes e só preenche depois de Substituir', async (_nome, parte) => {
      await abrirEditor({ rascunho: json(200, RASCUNHO) })
      preencher(parte)
      const antes = valores()
      await abrirJanela()

      pedir(TEMA)

      expect(await screen.findByText(PERGUNTA)).toBeInTheDocument()
      expect(valores()).toEqual(antes)

      fireEvent.click(screen.getByRole('button', { name: 'Substituir' }))

      await waitFor(() => expect(valores()).toEqual(DO_RASCUNHO))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('C19: "Cancelar" na pergunta deixa os cinco campos exatamente como estavam', async () => {
      await abrirEditor({ rascunho: json(200, RASCUNHO) })
      preencher(ANTES)
      await abrirJanela()

      pedir(TEMA)
      await screen.findByText(PERGUNTA)
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

      await waitFor(() => expect(screen.queryByText(PERGUNTA)).not.toBeInTheDocument())
      expect(valores()).toEqual(ANTES)
    })

    it('C21: com a resposta 503 e o formulário preenchido a janela segue aberta com a mensagem e os campos ficam como estavam', async () => {
      await abrirEditor({ rascunho: json(503, { error: 'ia_indisponivel' }) })
      preencher(ANTES)
      await abrirJanela()

      pedir(TEMA)

      expect(await screen.findByText(FALHA)).toBeInTheDocument()
      expect(valores()).toEqual(ANTES)
      expect(screen.queryByText(PERGUNTA)).not.toBeInTheDocument()
    })
  })

  it('C20: o preenchimento não chama createPost, updatePost nem publishPost, e Salvar Post envia o que a resposta trouxe', async () => {
    await abrirEditor({ rascunho: json(200, RASCUNHO) })
    await abrirJanela()
    pedir(TEMA)
    await waitFor(() => expect(valores()).toEqual(DO_RASCUNHO))

    expect(blogApi.createPost).not.toHaveBeenCalled()
    expect(blogApi.updatePost).not.toHaveBeenCalled()
    expect(blogApi.publishPost).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /Salvar Post/i }))

    await waitFor(() => expect(blogApi.createPost).toHaveBeenCalledTimes(1), { timeout: 5000 })
    const enviado = vi.mocked(blogApi.createPost).mock.calls[0][0]
    expect(enviado).toMatchObject({
      title: RASCUNHO.title,
      excerpt: RASCUNHO.excerpt,
      content_md: RASCUNHO.content_md,
      seo: { meta_title: RASCUNHO.seo.meta_title, meta_description: RASCUNHO.seo.meta_description },
    })
    expect(blogApi.updatePost).not.toHaveBeenCalled()
    expect(blogApi.publishPost).not.toHaveBeenCalled()
  })

  it('C21: com a resposta 503 e o formulário vazio a janela segue aberta, Escrever volta a ligar, o tema continua e os campos ficam vazios', async () => {
    await abrirEditor({ rascunho: json(503, { error: 'ia_indisponivel' }) })
    await abrirJanela()

    pedir(TEMA)

    expect(await screen.findByText(FALHA)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(botaoEscrever()).toBeEnabled()
    expect(tema()).toHaveValue(TEMA)
    expect(screen.queryByText('A IA está escrevendo…')).not.toBeInTheDocument()
    expect(valores()).toEqual(VAZIO)
  })

  it('C22: com o fetch rejeitando (sem rede) a janela mostra a mensagem e os campos ficam como estavam', async () => {
    await abrirEditor({ rascunho: () => Promise.reject(new TypeError('Failed to fetch')) })
    preencher({ titulo: 'Título antigo' })
    const antes = valores()
    await abrirJanela()

    pedir(TEMA)

    expect(await screen.findByText(FALHA)).toBeInTheDocument()
    expect(valores()).toEqual(antes)
  })

  it('C23: com um fetch que não responde, aos 29 s ainda escreve, aos 31 s mostra a mensagem, a requisição foi abortada e os campos ficam como estavam', async () => {
    const ia = await abrirEditor({ rascunho: semResposta })
    preencher({ titulo: 'Título antigo' })
    const antes = valores()
    await abrirJanela()
    fireEvent.change(tema(), { target: { value: TEMA } })
    vi.useFakeTimers()

    fireEvent.click(botaoEscrever())
    await act(async () => {
      await vi.advanceTimersByTimeAsync(29_000)
    })
    expect(screen.getByText('A IA está escrevendo…')).toBeInTheDocument()
    expect(screen.queryByText(FALHA)).not.toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000)
    })

    expect(screen.getByText(FALHA)).toBeInTheDocument()
    expect(ia.de('/admin/blog/ia/rascunho')).toHaveLength(1)
    expect(ia.de('/admin/blog/ia/rascunho')[0].signal?.aborted).toBe(true)
    expect(valores()).toEqual(antes)
  })

  it('C24: com a resposta 422 mostra "A IA não escreve sobre esse tema. Tente outro." e os campos ficam como estavam', async () => {
    await abrirEditor({ rascunho: json(422, { error: 'fora_do_escopo' }) })
    await abrirJanela()

    pedir(TEMA)

    expect(await screen.findByText('A IA não escreve sobre esse tema. Tente outro.')).toBeInTheDocument()
    expect(valores()).toEqual(VAZIO)
  })

  it('C25: com a resposta 429 mostra o limite do plano e os campos ficam como estavam', async () => {
    await abrirEditor({ rascunho: json(429, { error: 'teto_ia' }) })
    await abrirJanela()

    pedir(TEMA)

    expect(await screen.findByText('O limite de IA do seu plano por hoje acabou. Ele volta amanhã.')).toBeInTheDocument()
    expect(valores()).toEqual(VAZIO)
  })

  it('C26: com a resposta 403 ia_fora_do_plano mostra que a IA faz parte dos planos pagos e os campos ficam como estavam', async () => {
    await abrirEditor({ rascunho: json(403, { error: 'ia_fora_do_plano' }) })
    await abrirJanela()

    pedir(TEMA)

    const janela = screen.getByRole('dialog')
    expect(await within(janela).findByText('Escrever com IA faz parte dos planos pagos.')).toBeInTheDocument()
    expect(valores()).toEqual(VAZIO)
  })

  it.each([
    ['400 entrada_invalida', 400, { error: 'entrada_invalida', campo: 'tema' }],
    ['404 recurso_desligado', 404, { error: 'recurso_desligado' }],
    ['403 forbidden com permissao', 403, { error: 'forbidden', permissao: 'blog.post.criar' }],
    ['500', 500, { error: 'erro' }],
  ])('C27: a falha %s mostra a mensagem de falha e deixa os campos como estavam', async (_nome, status, corpo) => {
    await abrirEditor({ rascunho: json(status, corpo) })
    preencher({ titulo: 'Título antigo' })
    const antes = valores()
    await abrirJanela()

    pedir(TEMA)

    expect(await screen.findByText(FALHA)).toBeInTheDocument()
    expect(valores()).toEqual(antes)
  })

  describe('fechar a janela com a chamada em andamento', () => {
    function duasChamadas() {
      const primeira = pendente()
      const segunda = pendente()
      let n = 0
      return { primeira, segunda, rota: () => (n++ === 0 ? primeira.resposta : segunda.resposta) }
    }
    const outro = { ...RASCUNHO, title: 'Outro rascunho', excerpt: 'Outro resumo com mais de dez caracteres.', content_md: 'Outro texto do rascunho com mais de vinte caracteres.', seo: { meta_title: 'Outro meta', meta_description: 'Outra descrição' } }

    it('C28: a resposta que chega depois de "Cancelar" não muda o formulário nem reabre a janela, e o pedido seguinte preenche', async () => {
      const { primeira, segunda, rota } = duasChamadas()
      const ia = await abrirEditor({ rascunho: rota })
      await abrirJanela()
      pedir(TEMA)
      await waitFor(() => expect(ia.de('/admin/blog/ia/rascunho')).toHaveLength(1))

      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await act(async () => {
        primeira.resolver(json(200, RASCUNHO))
      })

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(valores()).toEqual(VAZIO)

      await abrirJanela()
      pedir(TEMA)
      await waitFor(() => expect(ia.de('/admin/blog/ia/rascunho')).toHaveLength(2))
      await act(async () => {
        segunda.resolver(json(200, outro))
      })

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(valores()).toEqual({ titulo: outro.title, resumo: outro.excerpt, texto: outro.content_md, metaTitulo: outro.seo.meta_title, metaDescricao: outro.seo.meta_description })
    })

    it('C28: reabrindo a janela e pedindo de novo, a resposta atrasada do primeiro pedido não preenche; só a do segundo', async () => {
      const { primeira, segunda, rota } = duasChamadas()
      const ia = await abrirEditor({ rascunho: rota })
      await abrirJanela()
      pedir(TEMA)
      await waitFor(() => expect(ia.de('/admin/blog/ia/rascunho')).toHaveLength(1))
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

      await abrirJanela()
      pedir(TEMA)
      await waitFor(() => expect(ia.de('/admin/blog/ia/rascunho')).toHaveLength(2))

      await act(async () => {
        primeira.resolver(json(200, RASCUNHO))
      })
      expect(screen.getByText('A IA está escrevendo…')).toBeInTheDocument()
      expect(valores()).toEqual(VAZIO)

      await act(async () => {
        segunda.resolver(json(200, outro))
      })
      await waitFor(() => expect(campo.titulo()).toHaveValue(outro.title))
      expect(valores().texto).toBe(outro.content_md)
    })
  })
})
