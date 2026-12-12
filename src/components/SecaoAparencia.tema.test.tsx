import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import SecaoAparencia from './SecaoAparencia'
import { type ConfigDoBlog } from '@/lib/api'
import { chaveDaConfig } from '@/hooks/useConfigDoBlog'
import { useAuthStore } from '@/store/useAuthStore'
import temas from '@/lib/temasDoBlog.json'

// spec: blog-temas S1 (o dono escolhe e salva o tema), AC 1 a 10.
// Só o fetch (a fronteira HTTP) é trocado: SecaoAparencia, configApi e fetchWithAuth são os reais,
// e a lista é a que o painel guarda (src/lib/temasDoBlog.json).

type Tema = {
  id: string
  label: string
  familia: string
  luminosidade: string
  fundo: string
  superficie: string
  texto: string
  destaque: string
  texto_do_destaque: string
}
const TEMAS = temas as Tema[]

const TENANT = 'tenant-1'
const CONFIG: ConfigDoBlog = {
  comentarios_modo: 'desligados',
  comentarios_novos: 0,
  endereco: 'clinica.unumblog.app',
  titulo: 'Clínica Vida',
  descricao: 'Notícias da clínica',
  logo_url: 'https://cdn.example/logo.webp',
  contato: { tipo: 'whatsapp', valor: '11987654321' },
}

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })

const fetchMock = vi.fn()
let client: QueryClient

function renderSecao(config: ConfigDoBlog = CONFIG) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  client.setQueryData(chaveDaConfig(TENANT), config)
  return render(
    <QueryClientProvider client={client}>
      <SecaoAparencia config={config} tenantId={TENANT} />
    </QueryClientProvider>,
  )
}

const grupoDeTemas = () => screen.getByRole('group', { name: 'Tema do blog' })
const opcoes = () => within(grupoDeTemas()).getAllByRole('radio')
const opcao = (nome: string) => within(grupoDeTemas()).getByRole('radio', { name: nome })
const marcadas = () => opcoes().filter((o) => (o as HTMLInputElement).checked)

function corpoDoPut() {
  const chamada = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')
  expect(chamada).toBeDefined()
  expect(String(chamada![0])).toMatch(/\/admin\/blog\/config$/)
  return JSON.parse(chamada![1].body as string)
}

describe('Seção Aparência: tema do blog (S1)', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    useAuthStore.setState({ token: 'tok-1', activeTenantId: TENANT })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('[C1] grupo Tema do blog fica depois do contato e antes do salvar', () => {
    renderSecao()
    const grupo = grupoDeTemas()
    const contato = screen.getByRole('group', { name: 'Botão de contato' })
    const salvar = screen.getByRole('button', { name: 'Salvar aparência' })
    expect(contato.compareDocumentPosition(grupo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(grupo.compareDocumentPosition(salvar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(
      within(grupo).getByText('Quinze famílias de cores, cada uma em três versões: clara, escura e de alto contraste.'),
    ).toBeInTheDocument()
  })

  it('[C2] 45 opções na ordem do arquivo com o label do tema', () => {
    renderSecao()
    expect(TEMAS).toHaveLength(45)
    const todas = opcoes()
    expect(todas).toHaveLength(45)
    expect(new Set(todas.map((o) => (o as HTMLInputElement).name)).size).toBe(1)
    TEMAS.forEach((tema, i) => {
      expect(todas[i]).toHaveAccessibleName(tema.label)
    })
    expect(todas[0]).toHaveAccessibleName('Ardósia Claro')
    expect(todas[1]).toHaveAccessibleName('Ardósia Escuro')
    expect(todas[2]).toHaveAccessibleName('Ardósia Alto contraste')
  })

  it('[C3] 15 famílias com o nome do tema claro sem Claro', () => {
    renderSecao()
    const familias = TEMAS.filter((t) => t.luminosidade === 'claro').map((t) => t.label.replace(/ Claro$/, ''))
    expect(familias).toHaveLength(15)
    const subgrupos = within(grupoDeTemas()).getAllByRole('group')
    expect(subgrupos).toHaveLength(15)
    subgrupos.forEach((subgrupo, i) => {
      expect(subgrupo).toHaveAccessibleName(familias[i])
      const dela = TEMAS.filter((t) => t.familia === TEMAS.find((c) => c.label === `${familias[i]} Claro`)!.familia)
      expect(dela).toHaveLength(3)
      const radios = within(subgrupo).getAllByRole('radio')
      expect(radios).toHaveLength(3)
      radios.forEach((radio, j) => expect(radio).toHaveAccessibleName(dela[j].label))
    })
    expect(familias).toEqual(expect.arrayContaining(['Ardósia', 'Índigo', 'Petróleo']))
  })

  it('[C4] config com t7 abre com t7 marcado', () => {
    renderSecao({ ...CONFIG, theme_id: 't7' })
    const marcado = marcadas()
    expect(marcado).toHaveLength(1)
    expect(marcado[0]).toHaveAccessibleName(TEMAS.find((t) => t.id === 't7')!.label)
  })

  it('[C5] config sem theme_id abre com t1 marcado', () => {
    renderSecao()
    const marcado = marcadas()
    expect(marcado).toHaveLength(1)
    expect(marcado[0]).toHaveAccessibleName('Ardósia Claro')
  })

  it('[C6] config com t99 abre com t1 marcado', () => {
    renderSecao({ ...CONFIG, theme_id: 't99' })
    const marcado = marcadas()
    expect(marcado).toHaveLength(1)
    expect(marcado[0]).toHaveAccessibleName('Ardósia Claro')
  })

  it('[C7] amostra de cada um dos 45 temas com as cores do tema', () => {
    renderSecao()
    for (const tema of TEMAS) {
      const rotulo = opcao(tema.label).closest('label') as HTMLElement
      expect(rotulo).not.toBeNull()
      expect(within(rotulo).getByTestId('amostra-do-tema')).toHaveStyle({ backgroundColor: tema.fundo })
      expect(within(rotulo).getByTestId('traco-do-tema')).toHaveStyle({ backgroundColor: tema.destaque })
      expect(within(rotulo).getByText(tema.label)).toHaveStyle({ color: tema.texto })
    }
  })

  it('[C8] marcar outro tema tira a confirmação e o erro do último salvamento', async () => {
    const user = userEvent.setup()
    renderSecao()
    fetchMock.mockResolvedValueOnce(json(200, {}))
    await user.click(screen.getByRole('button', { name: 'Salvar aparência' }))
    expect(await screen.findByText('Aparência salva. O blog mostra a mudança em até 2 minutos.')).toBeInTheDocument()
    await user.click(opcao('Índigo Claro'))
    expect(screen.queryByText(/Aparência salva/)).not.toBeInTheDocument()

    fetchMock.mockResolvedValueOnce(json(500, { error: 'falha' }))
    await user.click(screen.getByRole('button', { name: 'Salvar aparência' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await user.click(opcao('Índigo Escuro'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('[C9] salvar envia theme_id t7 junto do resto da aparência', async () => {
    const user = userEvent.setup()
    renderSecao()
    fetchMock.mockResolvedValueOnce(json(200, {}))
    await user.click(opcao(TEMAS.find((t) => t.id === 't7')!.label))
    await user.click(screen.getByRole('button', { name: 'Salvar aparência' }))
    await screen.findByText(/Aparência salva/)
    expect(corpoDoPut()).toEqual({
      titulo: 'Clínica Vida',
      descricao: 'Notícias da clínica',
      logo_url: 'https://cdn.example/logo.webp',
      contato: { tipo: 'whatsapp', valor: '11987654321' },
      theme_id: 't7',
    })
  })

  it('[C10] salvar sem tocar no tema envia theme_id t1', async () => {
    const user = userEvent.setup()
    renderSecao()
    fetchMock.mockResolvedValueOnce(json(200, {}))
    await user.click(screen.getByRole('button', { name: 'Salvar aparência' }))
    await screen.findByText(/Aparência salva/)
    expect(corpoDoPut().theme_id).toBe('t1')
  })

  it('[C11] 200 mostra a mensagem e mantém o tema salvo marcado', async () => {
    const user = userEvent.setup()
    const { unmount } = renderSecao()
    // a resposta não traz theme_id: o cache guarda o que o painel enviou
    fetchMock.mockResolvedValueOnce(json(200, {}))
    await user.click(opcao('Índigo Claro'))
    await user.click(screen.getByRole('button', { name: 'Salvar aparência' }))
    expect(await screen.findByText('Aparência salva. O blog mostra a mudança em até 2 minutos.')).toBeInTheDocument()
    expect(marcadas()).toHaveLength(1)
    expect(marcadas()[0]).toHaveAccessibleName('Índigo Claro')

    const guardada = client.getQueryData<ConfigDoBlog>(chaveDaConfig(TENANT))!
    unmount()
    renderSecao(guardada)
    expect(marcadas()).toHaveLength(1)
    expect(marcadas()[0]).toHaveAccessibleName('Índigo Claro')
  })

  it('[C12] 400 com campo theme_id avisa junto do grupo e marca inválido', async () => {
    const user = userEvent.setup()
    renderSecao({ ...CONFIG, theme_id: 't7' })
    fetchMock.mockResolvedValueOnce(json(400, { error: 'config_invalida', campo: 'theme_id' }))
    await user.click(screen.getByRole('button', { name: 'Salvar aparência' }))
    const aviso = await screen.findByText('Não foi possível salvar este tema. Atualize a página e escolha de novo.')
    const grupo = grupoDeTemas()
    expect(grupo).toBeInvalid()
    expect(grupo.getAttribute('aria-describedby')).toBe(aviso.id)
    expect(aviso.id).not.toBe('')
    expect(marcadas()).toHaveLength(1)
    expect(marcadas()[0]).toHaveAccessibleName(TEMAS.find((t) => t.id === 't7')!.label)
  })

  it('[C13] 400 com outro campo não marca o grupo de temas', async () => {
    const user = userEvent.setup()
    renderSecao()
    fetchMock.mockResolvedValueOnce(json(400, { error: 'config_invalida', campo: 'titulo' }))
    await user.click(screen.getByRole('button', { name: 'Salvar aparência' }))
    expect(await screen.findByText('Dê um título de até 60 caracteres.')).toBeInTheDocument()
    expect(grupoDeTemas()).not.toBeInvalid()
    expect(screen.queryByText(/Não foi possível salvar este tema/)).not.toBeInTheDocument()
  })

  it('[C14] 500 ao salvar mantém o tema escolhido e mostra o erro geral', async () => {
    const user = userEvent.setup()
    renderSecao()
    fetchMock.mockResolvedValueOnce(json(500, {}))
    await user.click(opcao('Índigo Escuro'))
    await user.click(screen.getByRole('button', { name: 'Salvar aparência' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível salvar a aparência.')
    expect(marcadas()).toHaveLength(1)
    expect(marcadas()[0]).toHaveAccessibleName('Índigo Escuro')
    expect(grupoDeTemas()).not.toBeInvalid()
    expect(screen.queryByText(/Não foi possível salvar este tema/)).not.toBeInTheDocument()
  })
})

const previa = () => screen.getByRole('region', { name: 'Prévia do tema' })

describe('Seção Aparência: prévia do tema (S2)', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    useAuthStore.setState({ token: 'tok-1', activeTenantId: TENANT })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('[C16] região Prévia do tema logo abaixo do grupo com título descrição cartão e botão', () => {
    renderSecao()
    const regiao = previa()
    expect(grupoDeTemas().compareDocumentPosition(regiao) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(
      regiao.compareDocumentPosition(screen.getByRole('button', { name: 'Salvar aparência' })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(within(regiao).getByText('Clínica Vida')).toBeInTheDocument()
    expect(within(regiao).getByText('Notícias da clínica')).toBeInTheDocument()
    expect(within(regiao).getByText('Título de um post')).toBeInTheDocument()
    expect(within(regiao).getByText('Falar no WhatsApp')).toBeInTheDocument()
  })

  it('[C17] prévia com título e descrição vazios usa os textos de exemplo', () => {
    renderSecao({ ...CONFIG, titulo: '', descricao: '' })
    expect(within(previa()).getByText('Seu blog')).toBeInTheDocument()
    expect(within(previa()).getByText('A descrição do seu blog aparece aqui.')).toBeInTheDocument()
  })

  it('[C18] prévia pintada com as cores de cada um dos 45 temas', () => {
    expect(TEMAS).toHaveLength(45)
    for (const tema of TEMAS) {
      const { unmount } = renderSecao({ ...CONFIG, theme_id: tema.id })
      const regiao = previa()
      expect(regiao, tema.id).toHaveStyle({ backgroundColor: tema.fundo })
      expect(within(regiao).getByText('Clínica Vida'), tema.id).toHaveStyle({ color: tema.texto })
      expect(within(regiao).getByText('Notícias da clínica'), tema.id).toHaveStyle({ color: tema.texto })
      expect(within(regiao).getByText('Título de um post'), tema.id).toHaveStyle({ backgroundColor: tema.superficie })
      const botao = within(regiao).getByText('Falar no WhatsApp')
      expect(botao, tema.id).toHaveStyle({ backgroundColor: tema.destaque, color: tema.texto_do_destaque })
      unmount()
    }
  })

  it('[C19] prévia muda na hora ao marcar tema ou digitar sem enviar pedido', async () => {
    const user = userEvent.setup()
    renderSecao()
    const t7 = TEMAS.find((t) => t.id === 't7')!
    await user.click(opcao(t7.label))
    expect(previa()).toHaveStyle({ backgroundColor: t7.fundo })
    expect(within(previa()).getByText('Falar no WhatsApp')).toHaveStyle({ backgroundColor: t7.destaque })
    await user.clear(screen.getByLabelText('Título do blog'))
    await user.type(screen.getByLabelText('Título do blog'), 'Novo nome')
    expect(within(previa()).getByText('Novo nome')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Descrição'))
    await user.type(screen.getByLabelText('Descrição'), 'Nova descrição')
    expect(within(previa()).getByText('Nova descrição')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('[C20] prévia traz o aviso das fontes do tema', () => {
    renderSecao()
    expect(within(previa()).getByText('As fontes do tema aparecem no blog.')).toBeInTheDocument()
  })

  it('[C21] botão da prévia fora do teclado e escondido do leitor de tela', async () => {
    const user = userEvent.setup()
    renderSecao()
    expect(screen.queryByRole('button', { name: 'Falar no WhatsApp' })).not.toBeInTheDocument()
    const botao = within(previa()).getByText('Falar no WhatsApp').closest('button, [aria-hidden]') as HTMLElement
    expect(botao).toHaveAttribute('tabindex', '-1')
    expect(botao).toHaveAttribute('aria-hidden', 'true')
    await user.click(botao)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
