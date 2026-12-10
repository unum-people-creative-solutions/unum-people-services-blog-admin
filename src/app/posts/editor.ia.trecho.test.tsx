import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'

import NewPostPage from './new/page'
import EditPostPage from './[id]/edit/page'
import { acessosApi, blogApi } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'
import { RASCUNHO, acessos, comQuery, json, pendente, semResposta, stubIa, tokenCom, umPost, type Rotas } from './editor.ia.helpers'

// spec: blog-ia-no-post (painel), S2 critérios 1 a 10 — "Reescrever com IA" no texto do post.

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
const FORA_DO_ESCOPO = 'A IA não escreve sobre esse tema. Tente outro.'
const TETO = 'O limite de IA do seu plano por hoje acabou. Ele volta amanhã.'
const PLANO = 'Escrever com IA faz parte dos planos pagos.'
const SELECIONE = 'Selecione de 20 a 4.000 caracteres.'
const MUDOU = 'O texto mudou. Selecione o trecho de novo.'

const TRECHO = 'o trecho que será reescrito' // 27 caracteres
const PROPOSTA = 'a proposta que a IA devolveu'
const TEXTO = `AAA ${TRECHO} BBB`
const INICIO = 4
const FIM = INICIO + TRECHO.length

const texto = () => document.getElementById('content-textarea') as HTMLTextAreaElement
const reescrever = () => screen.queryByRole('button', { name: 'Reescrever com IA' })

function digitar(valor: string) {
  fireEvent.change(texto(), { target: { value: valor } })
}

// Seleciona como quem arrasta o mouse sobre o texto: o intervalo muda e o mouse é solto.
function selecionar(inicio: number, fim: number) {
  const t = texto()
  t.focus()
  t.setSelectionRange(inicio, fim)
  fireEvent.mouseUp(t)
}

async function abrirEditor(rotas: Rotas, conteudo = TEXTO) {
  vi.mocked(acessosApi.get).mockResolvedValue(acessos(['blog.post.ver', 'blog.post.criar']))
  const ia = stubIa({ situacao: json(200, { disponivel: true }), ...rotas })
  comQuery(<NewPostPage />)
  await screen.findByRole('button', { name: 'Reescrever com IA' })
  digitar(conteudo)
  return ia
}

async function abrirJanela(inicio = INICIO, fim = FIM) {
  selecionar(inicio, fim)
  fireEvent.click(await screen.findByRole('button', { name: 'Reescrever com IA' }))
  return screen.findByRole('dialog')
}

const pedido = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }))

describe('Reescrever com IA', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: tokenCom('sub-ana'), activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    vi.mocked(blogApi.createPost).mockResolvedValue({} as never)
    vi.mocked(blogApi.getPost).mockResolvedValue(umPost())
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  describe('quando aparece', () => {
    it('C29: com a IA disponível o botão está na barra do Editor, some na aba Visualizar Preview e volta ao reabrir o Editor', async () => {
      await abrirEditor({})
      expect(reescrever()).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: /Visualizar Preview/ }))
      expect(reescrever()).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: /^Editor$/ }))
      expect(reescrever()).toBeInTheDocument()
    })

    it.each([
      ['a flag desligada', json(200, { disponivel: false, motivo: 'flag' })],
      ['a situação falhando (500)', json(500, { error: 'erro' })],
      ['o motivo plano', json(200, { disponivel: false, motivo: 'plano' })],
    ])('C30: sem a IA disponível (%s) "Reescrever com IA" não aparece', async (_nome, situacao) => {
      vi.mocked(acessosApi.get).mockResolvedValue(acessos(['blog.post.ver', 'blog.post.criar']))
      const ia = stubIa({ situacao })
      comQuery(<NewPostPage />)
      await screen.findByRole('button', { name: /Salvar Post/i })
      await waitFor(() => expect(ia.de('/admin/blog/ia', 'GET')).toHaveLength(1))
      await new Promise((r) => setTimeout(r, 0))

      expect(reescrever()).not.toBeInTheDocument()
    })
  })

  describe('tamanho da seleção', () => {
    const LONGO = 'a'.repeat(5000)

    it.each([
      ['nada', 0, false],
      ['19 caracteres', 19, false],
      ['20 caracteres', 20, true],
      ['4000 caracteres', 4000, true],
      ['4001 caracteres', 4001, false],
    ])('C31: seleção de %s', async (_nome, tamanho, ligado) => {
      await abrirEditor({}, LONGO)
      selecionar(0, tamanho)

      const botao = screen.getByRole('button', { name: 'Reescrever com IA' })
      if (ligado) {
        expect(botao).toBeEnabled()
        expect(screen.queryByText(SELECIONE)).not.toBeInTheDocument()
      } else {
        expect(botao).toBeDisabled()
        expect(screen.getByText(SELECIONE)).toBeInTheDocument()
      }
    })

    it('C31: seleção de 10 emojis (20 unidades de texto, 10 caracteres) fica desligada', async () => {
      await abrirEditor({}, '😀'.repeat(30))
      selecionar(0, 20)

      expect(screen.getByRole('button', { name: 'Reescrever com IA' })).toBeDisabled()
      expect(screen.getByText(SELECIONE)).toBeInTheDocument()
    })

    it('C31: seleção de 20 emojis (40 unidades de texto, 20 caracteres) fica ligada', async () => {
      await abrirEditor({}, '😀'.repeat(30))
      selecionar(0, 40)

      expect(screen.getByRole('button', { name: 'Reescrever com IA' })).toBeEnabled()
    })

    it('C43: depois que "Escrever com IA" troca o texto, a seleção antiga não vale: "Reescrever com IA" desliga e não chama a API', async () => {
      const ia = await abrirEditor({ rascunho: json(200, RASCUNHO) })
      selecionar(INICIO, FIM)
      expect(screen.getByRole('button', { name: 'Reescrever com IA' })).toBeEnabled()

      fireEvent.click(screen.getByRole('button', { name: 'Escrever com IA' }))
      fireEvent.change(await screen.findByLabelText('Sobre o que é o post?'), { target: { value: 'Dicas para dormir melhor' } })
      fireEvent.click(screen.getByRole('button', { name: 'Escrever' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Substituir' }))
      await waitFor(() => expect(texto()).toHaveValue(RASCUNHO.content_md))

      const botao = screen.getByRole('button', { name: 'Reescrever com IA' })
      expect(botao).toBeDisabled()
      expect(screen.getByText(SELECIONE)).toBeInTheDocument()
      fireEvent.click(botao)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(ia.de('/admin/blog/ia/trecho')).toHaveLength(0)
    })

    it('C32: a seleção acompanha o texto: reduzir a 19 desliga, selecionar de novo liga, digitar desliga', async () => {
      await abrirEditor({}, LONGO)
      const botao = () => screen.getByRole('button', { name: 'Reescrever com IA' })

      selecionar(0, 20)
      expect(botao()).toBeEnabled()

      const t = texto()
      t.setSelectionRange(0, 19)
      fireEvent.keyUp(t, { key: 'ArrowLeft', shiftKey: true })
      expect(botao()).toBeDisabled()

      selecionar(5, 30)
      expect(botao()).toBeEnabled()

      digitar(LONGO + 'b')
      t.setSelectionRange(LONGO.length + 1, LONGO.length + 1)
      expect(botao()).toBeDisabled()
    })
  })

  describe('a janela de pedidos', () => {
    it('C33: com seleção válida abre a janela com os quatro pedidos e o campo "Outro pedido" de até 200 caracteres, sem chamar a API', async () => {
      const ia = await abrirEditor({})
      const janela = await abrirJanela()

      for (const nome of ['Melhorar a escrita', 'Encurtar', 'Expandir', 'Deixar mais simples']) {
        expect(within(janela).getByRole('button', { name: nome })).toBeEnabled()
      }
      const livre = within(janela).getByLabelText('Outro pedido') as HTMLInputElement
      expect(livre).toHaveAttribute('maxLength', '200')
      expect(ia.de('/admin/blog/ia/trecho')).toHaveLength(0)
    })

    it.each([
      ['"Melhorar a escrita"', 'Melhorar a escrita', 'melhorar'],
      ['"Encurtar"', 'Encurtar', 'encurtar'],
      ['"Expandir"', 'Expandir', 'expandir'],
      ['"Deixar mais simples"', 'Deixar mais simples', 'simplificar'],
    ])('C34: %s chama POST /admin/blog/ia/trecho uma vez com o trecho selecionado, o pedido %s e instrucao vazia', async (_titulo, nome, valor) => {
      const ia = await abrirEditor({ trecho: pendente().resposta })
      await abrirJanela()

      pedido(nome)
      pedido(nome)

      await waitFor(() => expect(ia.de('/admin/blog/ia/trecho', 'POST')).toHaveLength(1))
      expect(ia.de('/admin/blog/ia/trecho')[0].corpo).toEqual({ trecho: TRECHO, pedido: valor, instrucao: '' })
    })

    it('C35: o campo Outro pedido chama a API com pedido livre e a instrucao sem os espaços das pontas; vazio ou só com espaços não chama', async () => {
      const ia = await abrirEditor({ trecho: pendente().resposta })
      const janela = await abrirJanela()
      const livre = within(janela).getByLabelText('Outro pedido')
      const enviar = () => within(janela).getByRole('button', { name: 'Pedir' })

      expect(enviar()).toBeDisabled()
      fireEvent.change(livre, { target: { value: '   ' } })
      expect(enviar()).toBeDisabled()
      fireEvent.click(enviar())
      expect(ia.de('/admin/blog/ia/trecho')).toHaveLength(0)

      fireEvent.change(livre, { target: { value: '  deixe mais divertido  ' } })
      fireEvent.click(enviar())

      await waitFor(() => expect(ia.de('/admin/blog/ia/trecho', 'POST')).toHaveLength(1))
      expect(ia.de('/admin/blog/ia/trecho')[0].corpo).toEqual({ trecho: TRECHO, pedido: 'livre', instrucao: 'deixe mais divertido' })
    })
  })

  describe('a proposta', () => {
    it('C36: com a resposta 200 mostra o trecho original e a proposta com Usar e Descartar; antes dela mostra "A IA está escrevendo…"', async () => {
      const espera = pendente()
      const ia = await abrirEditor({ trecho: espera.resposta })
      await abrirJanela()

      pedido('Encurtar')
      expect(await screen.findByText('A IA está escrevendo…')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Usar' })).not.toBeInTheDocument()

      await act(async () => {
        espera.resolver(json(200, { texto: PROPOSTA }))
      })

      const original = await screen.findByRole('group', { name: 'Trecho original' })
      expect(within(original).getByText(TRECHO)).toBeInTheDocument()
      expect(within(screen.getByRole('group', { name: 'Proposta' })).getByText(PROPOSTA)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Usar' })).toBeEnabled()
      expect(screen.getByRole('button', { name: 'Descartar' })).toBeEnabled()
      expect(ia.de('/admin/blog/ia/trecho')).toHaveLength(1)
    })

    it('C37: "Usar" troca só o trecho selecionado: AAA [trecho] BBB vira AAA [proposta] BBB, sem gravar o post', async () => {
      await abrirEditor({ trecho: json(200, { texto: PROPOSTA }) })
      await abrirJanela()
      pedido('Encurtar')

      fireEvent.click(await screen.findByRole('button', { name: 'Usar' }))

      await waitFor(() => expect(texto()).toHaveValue(`AAA ${PROPOSTA} BBB`))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(blogApi.createPost).not.toHaveBeenCalled()
      expect(blogApi.updatePost).not.toHaveBeenCalled()
      expect(blogApi.publishPost).not.toHaveBeenCalled()
    })

    it('C37: quando o mesmo trecho aparece antes, a troca é na posição selecionada e não na primeira ocorrência', async () => {
      const dois = `${TRECHO} | ${TRECHO}`
      await abrirEditor({ trecho: json(200, { texto: PROPOSTA }) }, dois)
      const segundo = TRECHO.length + 3
      await abrirJanela(segundo, segundo + TRECHO.length)
      pedido('Expandir')

      fireEvent.click(await screen.findByRole('button', { name: 'Usar' }))

      await waitFor(() => expect(texto()).toHaveValue(`${TRECHO} | ${PROPOSTA}`))
    })

    it('C38: "Descartar" fecha a janela e deixa o texto como estava', async () => {
      await abrirEditor({ trecho: json(200, { texto: PROPOSTA }) })
      await abrirJanela()
      pedido('Encurtar')

      fireEvent.click(await screen.findByRole('button', { name: 'Descartar' }))

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(texto()).toHaveValue(TEXTO)
      expect(blogApi.createPost).not.toHaveBeenCalled()
    })

    async function propostaPronta() {
      const espera = pendente()
      await abrirEditor({ trecho: espera.resposta })
      await abrirJanela()
      pedido('Encurtar')
      await act(async () => {
        espera.resolver(json(200, { texto: PROPOSTA }))
      })
      await screen.findByRole('button', { name: 'Usar' })
    }

    it('C39: o texto mudou antes do trecho: "Usar" não troca nada e mostra o aviso', async () => {
      await propostaPronta()
      const mudado = `NOVO ${TEXTO}`
      digitar(mudado)

      fireEvent.click(screen.getByRole('button', { name: 'Usar' }))

      expect(await screen.findByText(MUDOU)).toBeInTheDocument()
      expect(texto()).toHaveValue(mudado)
    })

    it('C39: o texto mudou dentro do trecho: "Usar" não troca nada e mostra o aviso', async () => {
      await propostaPronta()
      const mudado = TEXTO.replace('trecho', 'pedaço')
      digitar(mudado)

      fireEvent.click(screen.getByRole('button', { name: 'Usar' }))

      expect(await screen.findByText(MUDOU)).toBeInTheDocument()
      expect(texto()).toHaveValue(mudado)
    })

    it('C39: o texto mudou só depois do trecho: "Usar" troca o trecho e mantém o que foi escrito depois', async () => {
      await propostaPronta()
      digitar(`${TEXTO} e mais um parágrafo`)

      fireEvent.click(screen.getByRole('button', { name: 'Usar' }))

      await waitFor(() => expect(texto()).toHaveValue(`AAA ${PROPOSTA} BBB e mais um parágrafo`))
      expect(screen.queryByText(MUDOU)).not.toBeInTheDocument()
    })
  })

  describe('falhas', () => {
    it.each([
      ['503', () => json(503, { error: 'ia_indisponivel' }), FALHA],
      ['422', () => json(422, { error: 'fora_do_escopo' }), FORA_DO_ESCOPO],
      ['429', () => json(429, { error: 'teto_ia' }), TETO],
      ['403 ia_fora_do_plano', () => json(403, { error: 'ia_fora_do_plano' }), PLANO],
      ['400', () => json(400, { error: 'entrada_invalida', campo: 'trecho' }), FALHA],
      ['500', () => json(500, { error: 'erro' }), FALHA],
    ])('C40: a resposta %s mostra a mensagem do status e o texto fica como estava', async (_nome, rota, mensagem) => {
      const ia = await abrirEditor({ trecho: rota })
      await abrirJanela()

      pedido('Encurtar')

      expect(await screen.findByText(mensagem)).toBeInTheDocument()
      expect(ia.de('/admin/blog/ia/trecho')).toHaveLength(1)
      expect(texto()).toHaveValue(TEXTO)
      expect(screen.queryByRole('button', { name: 'Usar' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Encurtar' })).toBeEnabled()
    })

    it('C40: o fetch rejeitando (sem rede) mostra a mensagem de falha e o texto fica como estava', async () => {
      await abrirEditor({ trecho: () => Promise.reject(new TypeError('Failed to fetch')) })
      await abrirJanela()

      pedido('Encurtar')

      expect(await screen.findByText(FALHA)).toBeInTheDocument()
      expect(texto()).toHaveValue(TEXTO)
    })

    it('C40: o fetch que não responde: aos 29 s ainda escreve, aos 31 s mostra a falha, a requisição foi abortada e o texto fica como estava', async () => {
      const ia = await abrirEditor({ trecho: semResposta })
      await abrirJanela()
      vi.useFakeTimers()

      pedido('Encurtar')
      await act(async () => {
        await vi.advanceTimersByTimeAsync(29_000)
      })
      expect(screen.getByText('A IA está escrevendo…')).toBeInTheDocument()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_000)
      })

      expect(screen.getByText(FALHA)).toBeInTheDocument()
      expect(ia.de('/admin/blog/ia/trecho')[0].signal?.aborted).toBe(true)
      expect(texto()).toHaveValue(TEXTO)
    })

    it('C42: a resposta que chega depois de fechar a janela não abre proposta nem muda o texto', async () => {
      const espera = pendente()
      await abrirEditor({ trecho: espera.resposta })
      await abrirJanela()
      pedido('Encurtar')

      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await act(async () => {
        espera.resolver(json(200, { texto: PROPOSTA }))
      })

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Usar' })).not.toBeInTheDocument()
      expect(texto()).toHaveValue(TEXTO)
    })
  })

  describe('quem pode', () => {
    beforeEach(() => {
      vi.mocked(blogApi.getPost).mockResolvedValue(umPost({ author_id: 'sub-bia', content_md: TEXTO }))
    })

    it('C41: o Redator abrindo o post de outro autor não vê "Escrever com IA" nem "Reescrever com IA"', async () => {
      vi.mocked(acessosApi.get).mockResolvedValue(acessos(['blog.post.ver', 'blog.post.editar_proprio']))
      const ia = stubIa({ situacao: json(200, { disponivel: true }) })
      comQuery(<EditPostPage />)

      await screen.findByRole('button', { name: /Salvar Post/i })
      await waitFor(() => expect(ia.de('/admin/blog/ia', 'GET')).toHaveLength(1))
      await new Promise((r) => setTimeout(r, 0))

      expect(reescrever()).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Escrever com IA' })).not.toBeInTheDocument()
    })

    it('C41: quem tem blog.post.editar_qualquer vê os dois botões no post de outro autor', async () => {
      vi.mocked(acessosApi.get).mockResolvedValue(acessos(['blog.post.ver', 'blog.post.editar_qualquer']))
      stubIa({ situacao: json(200, { disponivel: true }) })
      comQuery(<EditPostPage />)

      expect(await screen.findByRole('button', { name: 'Reescrever com IA' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Escrever com IA' })).toBeEnabled()
    })
  })
})
