import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import ComentariosPage from './page'
import { acessosApi, comentariosApi, configApi, ErroDaApi, type Comentario, type MeusAcessos } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'

// spec: blog-comentarios COM-22 a COM-29, COM-32, COM-36, COM-37 (tela de comentários).

vi.mock('next/navigation', () => ({ usePathname: () => '/comentarios' }))
vi.mock('@/lib/pkce', () => ({ logoutFromHostedUI: vi.fn() }))
vi.mock('@/components/TenantSwitcher', () => ({ default: () => <div>Empresa</div> }))
vi.mock('@/lib/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...real,
    acessosApi: { get: vi.fn() },
    configApi: { get: vi.fn(), put: vi.fn() },
    comentariosApi: {
      vistos: vi.fn(),
      listar: vi.fn(),
      aprovar: vi.fn(),
      recusar: vi.fn(),
      apagar: vi.fn(),
      responder: vi.fn(),
      apagarResposta: vi.fn(),
    },
  }
})

const EDITOR = ['blog.post.ver', 'blog.post.criar', 'blog.comentario.moderar', 'blog.config.gerir']
const REVISOR = ['blog.post.ver', 'blog.comentario.moderar']
const REDATOR = ['blog.post.ver', 'blog.post.criar', 'blog.post.editar_proprio', 'blog.midia.enviar']

function acessos(blog: string[]): MeusAcessos {
  return {
    tenant_id: 'tenant-1',
    operador: false,
    ferramentas: [
      { id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p-x', nome: 'Papel', sistema: false, implicito: false }, permissoes: blog },
    ],
  }
}

type Aba = 'esperando' | 'publicados' | 'recusados'
const ROTULO: Record<Aba, string> = { esperando: 'Esperando aprovação', publicados: 'Publicados', recusados: 'Recusados' }

// Um comentário "no banco" da API de mentira: a aba em que ele está vai junto.
type NoBanco = Comentario & { aba: Aba }

function comentario(id: string, aba: Aba, extra: Partial<Comentario> = {}): NoBanco {
  return {
    id,
    aba,
    nome: `Pessoa ${id}`,
    email: `${id}@exemplo.com`,
    texto: `Texto do comentário ${id}.`,
    criado_em: '2026-12-09T15:30:00Z',
    situacao: aba === 'esperando' ? 'ESPERANDO' : aba === 'publicados' ? 'PUBLICADO' : 'RECUSADO',
    post: { id: 'post-1', title: 'Como cuidar da ansiedade' },
    resposta: null,
    ...extra,
  }
}

const RESPOSTA = { texto: 'Obrigada por ler.', criado_em: '2026-12-10T10:00:00Z' }

let banco: NoBanco[]

function publico(c: NoBanco): Comentario {
  const { aba, ...resto } = c
  void aba
  return resto
}

// A API de mentira: lista por aba e muda o banco como a API muda.
function ligarApi() {
  vi.mocked(comentariosApi.listar).mockImplementation(async (situacao) => ({
    itens: banco.filter((c) => c.aba === situacao).map(publico),
    cursor: null,
  }))
  vi.mocked(comentariosApi.vistos).mockResolvedValue({ comentarios_novos: 0 })
  vi.mocked(comentariosApi.aprovar).mockImplementation(async (id) => {
    const c = banco.find((x) => x.id === id)!
    c.aba = 'publicados'
    return publico(c)
  })
  vi.mocked(comentariosApi.recusar).mockImplementation(async (id) => {
    const c = banco.find((x) => x.id === id)!
    c.aba = 'recusados'
    return publico(c)
  })
  vi.mocked(comentariosApi.apagar).mockImplementation(async (id) => {
    banco = banco.filter((x) => x.id !== id)
  })
  vi.mocked(comentariosApi.responder).mockImplementation(async (id, texto) => {
    const c = banco.find((x) => x.id === id)!
    c.resposta = { texto, criado_em: '2026-12-10T11:00:00Z' }
    return publico(c)
  })
  vi.mocked(comentariosApi.apagarResposta).mockImplementation(async (id) => {
    const c = banco.find((x) => x.id === id)!
    c.resposta = null
    return publico(c)
  })
}

function renderTela() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ComentariosPage />
    </QueryClientProvider>,
  )
}

async function abrirAba(aba: Aba) {
  await userEvent.click(await screen.findByRole('tab', { name: ROTULO[aba] }))
}

function cartao(id: string) {
  return screen.findByRole('article', { name: `Comentário de Pessoa ${id}` })
}

const cursoresPedidos = (situacao: Aba) =>
  vi.mocked(comentariosApi.listar).mock.calls.filter((c) => c[0] === situacao).map((c) => c[1] ?? null)

describe('Tela de comentários', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(REVISOR))
    vi.mocked(configApi.get).mockResolvedValue({ comentarios_modo: 'aprovar', comentarios_novos: 0 })
    banco = []
    ligarApi()
  })

  it('ao abrir chama vistos uma vez e abre a aba Esperando aprovação', async () => {
    banco = [comentario('c-1', 'esperando'), comentario('c-2', 'publicados')]
    renderTela()
    expect(await screen.findByRole('tab', { name: 'Esperando aprovação' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Publicados' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('tab', { name: 'Recusados' })).toHaveAttribute('aria-selected', 'false')
    expect(await cartao('c-1')).toBeInTheDocument()
    expect(screen.queryByRole('article', { name: 'Comentário de Pessoa c-2' })).not.toBeInTheDocument()
    // ir e voltar entre abas não conta de novo como abrir a tela
    await abrirAba('publicados')
    await abrirAba('esperando')
    expect(comentariosApi.vistos).toHaveBeenCalledTimes(1)
  })

  it('cada aba pede a sua situação e, vazia, mostra Nenhum comentário aqui.', async () => {
    renderTela()
    for (const aba of ['esperando', 'publicados', 'recusados'] as const) {
      await abrirAba(aba)
      await waitFor(() => expect(cursoresPedidos(aba)).toEqual([null]))
      expect(await screen.findByText('Nenhum comentário aqui.')).toBeInTheDocument()
    }
  })

  it('mostra nome, e-mail, post, data e o texto como texto puro com as quebras de linha', async () => {
    const texto = 'linha 1\nlinha 2 <b>x</b>'
    banco = [comentario('c-1', 'esperando', { nome: 'Pessoa c-1', email: 'ana@exemplo.com', texto })]
    renderTela()
    const card = await cartao('c-1')
    expect(within(card).getByText('Pessoa c-1')).toBeInTheDocument()
    expect(within(card).getByText('ana@exemplo.com')).toBeInTheDocument()
    expect(within(card).getByText('Como cuidar da ansiedade')).toBeInTheDocument()
    expect(within(card).getByText(/10\/12\/2026|09\/12\/2026/)).toBeInTheDocument()
    const corpo = within(card).getByText((_, el) => el?.textContent === texto && el.children.length === 0)
    expect(corpo.textContent).toBe('linha 1\nlinha 2 <b>x</b>')
    expect(card.querySelector('b')).toBeNull()
    expect(corpo).toHaveClass('whitespace-pre-wrap')
  })

  it('Carregar mais traz a página seguinte com o cursor', async () => {
    vi.mocked(comentariosApi.listar).mockImplementation(async (_situacao, cursor) =>
      cursor === 'c2'
        ? { itens: [publico(comentario('c-2', 'esperando'))], cursor: null }
        : { itens: [publico(comentario('c-1', 'esperando'))], cursor: 'c2' },
    )
    renderTela()
    expect(await cartao('c-1')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))
    expect(await cartao('c-2')).toBeInTheDocument()
    expect(cursoresPedidos('esperando')).toEqual([null, 'c2'])
    expect(screen.getByRole('article', { name: 'Comentário de Pessoa c-1' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument()
  })

  it('sem cursor não mostra Carregar mais', async () => {
    banco = [comentario('c-1', 'esperando')]
    renderTela()
    expect(await cartao('c-1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument()
  })

  it('Aprovar em Esperando aprovação manda para Publicados', async () => {
    banco = [comentario('c-1', 'esperando')]
    renderTela()
    await userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Aprovar' }))
    await waitFor(() => expect(comentariosApi.aprovar).toHaveBeenCalledWith('c-1'))
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Comentário de Pessoa c-1' })).not.toBeInTheDocument())
    await abrirAba('publicados')
    expect(await cartao('c-1')).toBeInTheDocument()
  })

  it('Aprovar em Recusados manda para Publicados', async () => {
    banco = [comentario('c-1', 'recusados')]
    renderTela()
    await abrirAba('recusados')
    await userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Aprovar' }))
    await waitFor(() => expect(comentariosApi.aprovar).toHaveBeenCalledWith('c-1'))
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Comentário de Pessoa c-1' })).not.toBeInTheDocument())
    await abrirAba('publicados')
    expect(await cartao('c-1')).toBeInTheDocument()
  })

  it('Recusar em Esperando aprovação manda para Recusados', async () => {
    banco = [comentario('c-1', 'esperando')]
    renderTela()
    await userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Recusar' }))
    await waitFor(() => expect(comentariosApi.recusar).toHaveBeenCalledWith('c-1'))
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Comentário de Pessoa c-1' })).not.toBeInTheDocument())
    await abrirAba('recusados')
    expect(await cartao('c-1')).toBeInTheDocument()
  })

  it('Apagar confirmado chama o DELETE e o comentário some', async () => {
    banco = [comentario('c-1', 'esperando')]
    renderTela()
    await userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Apagar' }))
    expect(screen.getByText('Apagar este comentário? Isso não pode ser desfeito.')).toBeInTheDocument()
    expect(comentariosApi.apagar).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Sim, apagar' }))
    await waitFor(() => expect(comentariosApi.apagar).toHaveBeenCalledWith('c-1'))
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Comentário de Pessoa c-1' })).not.toBeInTheDocument())
    expect(await screen.findByText('Nenhum comentário aqui.')).toBeInTheDocument()
  })

  it('Apagar sem confirmar não chama a API e mantém o comentário', async () => {
    banco = [comentario('c-1', 'esperando')]
    renderTela()
    await userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Apagar' }))
    expect(screen.getByText('Apagar este comentário? Isso não pode ser desfeito.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(comentariosApi.apagar).not.toHaveBeenCalled()
    expect(screen.queryByText('Apagar este comentário? Isso não pode ser desfeito.')).not.toBeInTheDocument()
    expect(await cartao('c-1')).toBeInTheDocument()
  })

  it('Responder abre o campo, salva pelo PUT e mostra a resposta embaixo', async () => {
    banco = [comentario('c-1', 'publicados')]
    renderTela()
    await abrirAba('publicados')
    await userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Responder' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Resposta' }), 'Obrigado pelo comentário.')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar resposta' }))
    await waitFor(() => expect(comentariosApi.responder).toHaveBeenCalledWith('c-1', 'Obrigado pelo comentário.'))
    const card = await cartao('c-1')
    expect(await within(card).findByText('Obrigado pelo comentário.')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Resposta' })).not.toBeInTheDocument()
  })

  it('com resposta oferece Editar resposta e Apagar resposta e não Responder', async () => {
    banco = [comentario('c-1', 'publicados', { resposta: RESPOSTA })]
    renderTela()
    await abrirAba('publicados')
    const card = await cartao('c-1')
    expect(within(card).getByText('Obrigada por ler.')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Editar resposta' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Apagar resposta' })).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Responder' })).not.toBeInTheDocument()
  })

  it('Editar resposta abre com o texto atual e salva o novo', async () => {
    banco = [comentario('c-1', 'publicados', { resposta: RESPOSTA })]
    renderTela()
    await abrirAba('publicados')
    await userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Editar resposta' }))
    const campo = screen.getByRole('textbox', { name: 'Resposta' })
    expect(campo).toHaveValue('Obrigada por ler.')
    expect(comentariosApi.responder).not.toHaveBeenCalled()
    await userEvent.clear(campo)
    await userEvent.type(campo, 'Texto novo da resposta.')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar resposta' }))
    await waitFor(() => expect(comentariosApi.responder).toHaveBeenCalledWith('c-1', 'Texto novo da resposta.'))
    const card = await cartao('c-1')
    expect(await within(card).findByText('Texto novo da resposta.')).toBeInTheDocument()
    expect(within(card).queryByText('Obrigada por ler.')).not.toBeInTheDocument()
  })

  it('Apagar resposta chama o DELETE, a resposta some e Responder volta', async () => {
    banco = [comentario('c-1', 'publicados', { resposta: RESPOSTA })]
    renderTela()
    await abrirAba('publicados')
    await userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Apagar resposta' }))
    await waitFor(() => expect(comentariosApi.apagarResposta).toHaveBeenCalledWith('c-1'))
    const card = await cartao('c-1')
    expect(await within(card).findByRole('button', { name: 'Responder' })).toBeInTheDocument()
    expect(within(card).queryByText('Obrigada por ler.')).not.toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Editar resposta' })).not.toBeInTheDocument()
  })

  it('resposta vazia ou em branco mostra o motivo e não chama a API', async () => {
    banco = [comentario('c-1', 'publicados')]
    renderTela()
    await abrirAba('publicados')
    await userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Responder' }))
    for (const texto of ['', '   ']) {
      const campo = screen.getByRole('textbox', { name: 'Resposta' })
      fireEvent.change(campo, { target: { value: texto } })
      await userEvent.click(screen.getByRole('button', { name: 'Salvar resposta' }))
      expect(await screen.findByText('A resposta não pode ficar vazia.')).toBeInTheDocument()
      expect(comentariosApi.responder).not.toHaveBeenCalled()
      fireEvent.change(campo, { target: { value: 'ok' } })
      await waitFor(() => expect(screen.queryByText('A resposta não pode ficar vazia.')).not.toBeInTheDocument())
    }
  })

  it('resposta de 2001 caracteres mostra o motivo e não chama a API', async () => {
    banco = [comentario('c-1', 'publicados')]
    renderTela()
    await abrirAba('publicados')
    await userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Responder' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Resposta' }), { target: { value: 'a'.repeat(2001) } })
    await userEvent.click(screen.getByRole('button', { name: 'Salvar resposta' }))
    expect(await screen.findByText('A resposta pode ter no máximo 2.000 caracteres.')).toBeInTheDocument()
    expect(comentariosApi.responder).not.toHaveBeenCalled()
  })

  it('respostas de 1 e de 2000 caracteres são enviadas', async () => {
    for (const tamanho of [1, 2000]) {
      banco = [comentario('c-1', 'publicados')]
      vi.mocked(comentariosApi.responder).mockClear()
      const { unmount } = renderTela()
      await abrirAba('publicados')
      await userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Responder' }))
      fireEvent.change(screen.getByRole('textbox', { name: 'Resposta' }), { target: { value: 'a'.repeat(tamanho) } })
      await userEvent.click(screen.getByRole('button', { name: 'Salvar resposta' }))
      await waitFor(() => expect(comentariosApi.responder).toHaveBeenCalledWith('c-1', 'a'.repeat(tamanho)))
      expect(screen.queryByText('A resposta pode ter no máximo 2.000 caracteres.')).not.toBeInTheDocument()
      unmount()
    }
  })

  it('409 comentario_mudou avisa e recarrega a aba, nas três ações', async () => {
    const mudou = () => new ErroDaApi('comentario_mudou', 409)
    const casos: { aba: Aba; botao: string; chamada: () => unknown }[] = [
      { aba: 'esperando', botao: 'Aprovar', chamada: () => vi.mocked(comentariosApi.aprovar).mockRejectedValue(mudou()) },
      { aba: 'esperando', botao: 'Recusar', chamada: () => vi.mocked(comentariosApi.recusar).mockRejectedValue(mudou()) },
      { aba: 'publicados', botao: 'Responder', chamada: () => vi.mocked(comentariosApi.responder).mockRejectedValue(mudou()) },
    ]
    for (const { aba, botao, chamada } of casos) {
      banco = [comentario('c-1', aba)]
      vi.mocked(comentariosApi.listar).mockClear()
      chamada()
      const { unmount } = renderTela()
      if (aba !== 'esperando') await abrirAba(aba)
      await userEvent.click(within(await cartao('c-1')).getByRole('button', { name: botao }))
      if (botao === 'Responder') {
        fireEvent.change(screen.getByRole('textbox', { name: 'Resposta' }), { target: { value: 'Obrigado.' } })
        await userEvent.click(screen.getByRole('button', { name: 'Salvar resposta' }))
      }
      expect(await screen.findByText('Este comentário já foi alterado por outra pessoa.')).toBeInTheDocument()
      await waitFor(() => expect(cursoresPedidos(aba).length).toBeGreaterThanOrEqual(2))
      unmount()
    }
  })

  it('falha de outro motivo mostra a mensagem e mantém o comentário, nas seis ações', async () => {
    const falha = () => new ErroDaApi('Sem permissão para moderar', 403)
    const sem = (id: string, aba: Aba) => comentario(id, aba)
    const com = (id: string, aba: Aba) => comentario(id, aba, { resposta: RESPOSTA })
    const casos: { aba: Aba; seed: NoBanco; fazer: () => Promise<void>; falhar: () => void }[] = [
      {
        aba: 'esperando', seed: sem('c-1', 'esperando'),
        falhar: () => vi.mocked(comentariosApi.aprovar).mockRejectedValue(falha()),
        fazer: async () => userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Aprovar' })),
      },
      {
        aba: 'esperando', seed: sem('c-1', 'esperando'),
        falhar: () => vi.mocked(comentariosApi.recusar).mockRejectedValue(falha()),
        fazer: async () => userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Recusar' })),
      },
      {
        aba: 'esperando', seed: sem('c-1', 'esperando'),
        falhar: () => vi.mocked(comentariosApi.apagar).mockRejectedValue(falha()),
        fazer: async () => {
          await userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Apagar' }))
          await userEvent.click(screen.getByRole('button', { name: 'Sim, apagar' }))
        },
      },
      {
        aba: 'publicados', seed: sem('c-1', 'publicados'),
        falhar: () => vi.mocked(comentariosApi.responder).mockRejectedValue(falha()),
        fazer: async () => {
          await userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Responder' }))
          fireEvent.change(screen.getByRole('textbox', { name: 'Resposta' }), { target: { value: 'Obrigado.' } })
          await userEvent.click(screen.getByRole('button', { name: 'Salvar resposta' }))
        },
      },
      {
        aba: 'publicados', seed: com('c-1', 'publicados'),
        falhar: () => vi.mocked(comentariosApi.responder).mockRejectedValue(falha()),
        fazer: async () => {
          await userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Editar resposta' }))
          fireEvent.change(screen.getByRole('textbox', { name: 'Resposta' }), { target: { value: 'Outro texto.' } })
          await userEvent.click(screen.getByRole('button', { name: 'Salvar resposta' }))
        },
      },
      {
        aba: 'publicados', seed: com('c-1', 'publicados'),
        falhar: () => vi.mocked(comentariosApi.apagarResposta).mockRejectedValue(falha()),
        fazer: async () => userEvent.click(within(await cartao('c-1')).getByRole('button', { name: 'Apagar resposta' })),
      },
    ]
    for (const { aba, seed, fazer, falhar } of casos) {
      banco = [seed]
      falhar()
      const { unmount } = renderTela()
      if (aba !== 'esperando') await abrirAba(aba)
      await fazer()
      expect(await screen.findByText('Sem permissão para moderar')).toBeInTheDocument()
      // O campo de resposta pode ter ficado aberto com o rascunho: fechá-lo mostra o que está gravado.
      const cancelar = screen.queryByRole('button', { name: 'Cancelar' })
      if (cancelar) await userEvent.click(cancelar)
      const card = await cartao('c-1')
      expect(within(card).getByText('Texto do comentário c-1.')).toBeInTheDocument()
      if (seed.resposta) expect(within(card).getByText('Obrigada por ler.')).toBeInTheDocument()
      else expect(within(card).queryByText('Obrigado.')).not.toBeInTheDocument()
      expect(screen.queryByText('Este comentário já foi alterado por outra pessoa.')).not.toBeInTheDocument()
      unmount()
      vi.clearAllMocks()
      ligarApi()
    }
  })

  it('sem blog.comentario.moderar mostra o aviso e não chama as rotas de comentários', async () => {
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(REDATOR))
    renderTela()
    expect(await screen.findByText('Você não tem acesso aos comentários deste blog.')).toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 20))
    for (const rota of Object.values(comentariosApi)) expect(rota).not.toHaveBeenCalled()
  })

  it('ao abrir a tela o número do menu some', async () => {
    vi.mocked(acessosApi.get).mockResolvedValue(acessos(EDITOR))
    // A API zera o contador quando recebe o "vistos".
    let novos = 3
    vi.mocked(configApi.get).mockImplementation(async () => ({ comentarios_modo: 'aprovar', comentarios_novos: novos }))
    let liberar!: () => void
    vi.mocked(comentariosApi.vistos).mockImplementation(
      () => new Promise((resolve) => {
        liberar = () => {
          novos = 0
          resolve({ comentarios_novos: 0 })
        }
      }),
    )
    renderTela()
    const link = await screen.findByRole('link', { name: /Comentários/ })
    await waitFor(() => expect(link).toHaveTextContent('3'))
    await waitFor(() => expect(comentariosApi.vistos).toHaveBeenCalled())
    await act(async () => liberar())
    await waitFor(() => expect(screen.getByRole('link', { name: /Comentários/ }).textContent).toBe('Comentários'))
  })
})
