import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import ConfiguracoesPage from './page'
import { MENSAGEM_SEM_PERMISSAO, type MeusAcessos } from '@/lib/api'
import { useAuthStore } from '@/store/useAuthStore'

// spec: blog-gratuito BGR-27 a BGR-29 (seção Aparência). Só o fetch (a fronteira HTTP) é trocado:
// configApi, blogApi e fetchWithAuth são os reais, para provar o corpo enviado e os erros.

vi.mock('next/navigation', () => ({ usePathname: () => '/configuracoes' }))
vi.mock('@/lib/pkce', () => ({ logoutFromHostedUI: vi.fn(), redirectToHostedUI: vi.fn() }))
vi.mock('@/components/TenantSwitcher', () => ({ default: () => <div>Empresa</div> }))

const ENDERECO = 'meu-blog.unumblog.app'
const URL_DO_ENVIO = 'https://s3.example/up/logo.png'
const URL_PUBLICA = 'https://cdn.example/logo-novo.png'
const URL_PUBLICA_2 = 'https://cdn.example/logo-outro.png'
const BLOB = 'blob:logo-local'

const acessos: MeusAcessos = {
  tenant_id: 'tenant-1',
  operador: false,
  ferramentas: [
    { id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p', nome: 'P', sistema: false, implicito: false }, permissoes: ['blog.post.ver', 'blog.config.gerir'] },
  ],
}

type Corpo = Record<string, unknown>
type ConfigDaApi = Record<string, unknown>

function configBase(sobrescreve: ConfigDaApi = {}): ConfigDaApi {
  return {
    comentarios_modo: 'desligados',
    comentarios_novos: 0,
    endereco: ENDERECO,
    gratuito: true,
    imagens_usadas_bytes: 0,
    titulo: 'Meu Blog',
    descricao: 'Receitas simples',
    logo_url: 'https://cdn.example/logo.png',
    contato: null,
    ...sobrescreve,
  }
}

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })

let configPorEmpresa: Record<string, ConfigDaApi>
let respostaDoPut: (corpo: Corpo, empresa: string) => Response | Promise<Response>
// A `public_url` que o envio devolve e os HEAD que a tela fez nela, cada um esperando a resposta do teste.
let publicaDaVez: string
let cabecas: { url: string; responder: (status: number) => void }[]
const fetchMock = vi.fn()
let criarBlob: MockInstance
let liberarBlob: MockInstance

function caminho(url: unknown) {
  return String(url).replace(/^https?:\/\/localhost:3000/, '')
}

function putsDaConfig(): Corpo[] {
  return fetchMock.mock.calls
    .filter(([url, init]) => caminho(url) === '/admin/blog/config' && init?.method === 'PUT')
    .map(([, init]) => JSON.parse(init.body as string) as Corpo)
}

function chamadasA(alvo: string, metodo: string) {
  return fetchMock.mock.calls.filter(([url, init]) => caminho(url) === alvo && init?.method === metodo)
}

function renderTela() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ConfiguracoesPage />
    </QueryClientProvider>,
  )
}

async function abrirAparencia(config: ConfigDaApi = configBase()) {
  configPorEmpresa['tenant-1'] = config
  renderTela()
  return screen.findByRole('form', { name: 'Aparência' })
}

const titulo = () => screen.getByLabelText('Título do blog')
const descricao = () => screen.getByLabelText('Descrição')
const botaoDeContato = () => screen.getByRole('group', { name: 'Botão de contato' })
const logo = () => screen.getByRole('group', { name: 'Logo' })
const salvar = () => userEvent.click(screen.getByRole('button', { name: 'Salvar aparência' }))
const digitar = (campo: HTMLElement, valor: string) => fireEvent.change(campo, { target: { value: valor } })
const escolherLogo = (nome = 'logo.png') =>
  userEvent.upload(screen.getByLabelText('Escolher logo'), new File(['abc'], nome, { type: 'image/png' }))
const previaDoLogo = () => within(logo()).getByRole('img', { name: 'Prévia do logo' })
const responderCabeca = (url: string, status: number) =>
  act(async () => {
    cabecas.filter((c) => c.url === url).forEach((c) => c.responder(status))
    await Promise.resolve()
  })
const escolherContato = (nome: string) => userEvent.click(within(botaoDeContato()).getByRole('radio', { name: nome }))

describe('Seção Aparência', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    configPorEmpresa = { 'tenant-1': configBase(), 'tenant-2': configBase({ titulo: 'Loja Dois' }) }
    respostaDoPut = (corpo, empresa) => json(200, { ...configPorEmpresa[empresa], ...corpo })
    fetchMock.mockImplementation(async (url: unknown, init: RequestInit = {}) => {
      const alvo = caminho(url)
      const empresa = new Headers(init.headers).get('X-Tenant-ID') ?? 'tenant-1'
      if (alvo === '/me/acessos') return json(200, acessos)
      if (alvo === '/admin/blog/config' && (init.method ?? 'GET') === 'GET') return json(200, configPorEmpresa[empresa])
      if (alvo === '/admin/blog/config' && init.method === 'PUT') {
        return respostaDoPut(JSON.parse(init.body as string), empresa)
      }
      if (alvo === '/admin/blog/media/upload-url') return json(200, { upload_url: URL_DO_ENVIO, public_url: publicaDaVez })
      if (alvo === URL_DO_ENVIO) return new Response(null, { status: 200 })
      if (init.method === 'HEAD') {
        return new Promise<Response>((resolve) => {
          cabecas.push({ url: alvo, responder: (status) => resolve(new Response(null, { status })) })
        })
      }
      return json(404, { error: 'nao_encontrado' })
    })
    publicaDaVez = URL_PUBLICA
    cabecas = []
    criarBlob = vi.spyOn(URL, 'createObjectURL').mockReturnValue(BLOB)
    liberarBlob = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.stubGlobal('fetch', fetchMock)
    useAuthStore.setState({ token: null, activeTenantId: 'tenant-1', activeTenantName: 'Loja', isAuthenticated: true, isAdmin: false })
  })
  afterEach(() => {
    criarBlob.mockRestore()
    liberarBlob.mockRestore()
    vi.unstubAllGlobals()
  })

  it('mostra os campos preenchidos com a configuração', async () => {
    const secao = await abrirAparencia()
    expect(within(secao).getByRole('heading', { name: 'Aparência' })).toBeInTheDocument()
    expect(titulo()).toHaveValue('Meu Blog')
    expect(descricao()).toHaveValue('Receitas simples')
    expect(within(logo()).getByRole('img', { name: 'Prévia do logo' })).toHaveAttribute('src', 'https://cdn.example/logo.png')
    expect(botaoDeContato()).toBeInTheDocument()
  })

  it('botão de contato abre marcado nos três casos', async () => {
    await abrirAparencia(configBase({ contato: null }))
    expect(within(botaoDeContato()).getByRole('radio', { name: 'Sem botão' })).toBeChecked()
    expect(screen.queryByLabelText('Celular')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Endereço do link')).not.toBeInTheDocument()
    cleanupTela()

    await abrirAparencia(configBase({ contato: { tipo: 'whatsapp', valor: '11999887766' } }))
    expect(within(botaoDeContato()).getByRole('radio', { name: 'WhatsApp' })).toBeChecked()
    expect(screen.getByLabelText('Celular')).toHaveValue('11999887766')
    cleanupTela()

    await abrirAparencia(configBase({ contato: { tipo: 'link', valor: 'https://exemplo.com/fale' } }))
    expect(within(botaoDeContato()).getByRole('radio', { name: 'Link' })).toBeChecked()
    expect(screen.getByLabelText('Endereço do link')).toHaveValue('https://exemplo.com/fale')
  })

  it('sem endereço não mostra a aparência', async () => {
    configPorEmpresa['tenant-1'] = configBase({ endereco: '', gratuito: false })
    renderTela()
    await screen.findByRole('heading', { name: 'Comentários' })
    expect(screen.queryByRole('heading', { name: 'Aparência' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Título do blog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Salvar aparência' })).not.toBeInTheDocument()
  })

  it('título inválido mostra o aviso e não salva', async () => {
    await abrirAparencia()
    for (const invalido of ['', '   ', 'x'.repeat(61)]) {
      digitar(titulo(), invalido)
      await salvar()
      expect(await screen.findByText('Dê um título de até 60 caracteres.')).toBeInTheDocument()
      expect(titulo()).toHaveAccessibleDescription('Dê um título de até 60 caracteres.')
    }
    expect(putsDaConfig()).toHaveLength(0)
  })

  it('título de 60 caracteres e com espaços nas pontas é salvo aparado', async () => {
    await abrirAparencia()
    digitar(titulo(), 'x'.repeat(60))
    await salvar()
    await waitFor(() => expect(putsDaConfig()).toHaveLength(1))
    expect(putsDaConfig()[0].titulo).toBe('x'.repeat(60))
    expect(screen.queryByText('Dê um título de até 60 caracteres.')).not.toBeInTheDocument()

    digitar(titulo(), '  Meu blog  ')
    await salvar()
    await waitFor(() => expect(putsDaConfig()).toHaveLength(2))
    expect(putsDaConfig()[1].titulo).toBe('Meu blog')
  })

  it('descrição passa de 160 não salva e 160 e vazia salvam', async () => {
    await abrirAparencia()
    digitar(descricao(), 'd'.repeat(161))
    await salvar()
    expect(await screen.findByText('Use até 160 caracteres.')).toBeInTheDocument()
    expect(descricao()).toHaveAccessibleDescription('Use até 160 caracteres.')
    expect(putsDaConfig()).toHaveLength(0)

    digitar(descricao(), 'd'.repeat(160))
    await salvar()
    await waitFor(() => expect(putsDaConfig()).toHaveLength(1))
    expect(putsDaConfig()[0].descricao).toBe('d'.repeat(160))
    expect(screen.queryByText('Use até 160 caracteres.')).not.toBeInTheDocument()

    digitar(descricao(), '')
    await salvar()
    await waitFor(() => expect(putsDaConfig()).toHaveLength(2))
    expect(putsDaConfig()[1].descricao).toBe('')
  })

  it('opções do botão de contato e o campo de cada uma', async () => {
    await abrirAparencia()
    const nomes = within(botaoDeContato()).getAllByRole('radio').map((r) => r.getAttribute('aria-label') ?? r.closest('label')?.textContent)
    expect(nomes).toEqual(['Sem botão', 'WhatsApp', 'Link'])

    await escolherContato('WhatsApp')
    expect(screen.getByLabelText('Celular')).toBeInTheDocument()
    expect(screen.queryByLabelText('Endereço do link')).not.toBeInTheDocument()

    await escolherContato('Link')
    expect(screen.getByLabelText('Endereço do link')).toBeInTheDocument()
    expect(screen.queryByLabelText('Celular')).not.toBeInTheDocument()

    await escolherContato('Sem botão')
    expect(screen.queryByLabelText('Celular')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Endereço do link')).not.toBeInTheDocument()
  })

  it('celular inválido não salva e celular válido vai só com dígitos', async () => {
    await abrirAparencia()
    await escolherContato('WhatsApp')
    for (const invalido of ['1133334444', '119998877', 'abc', '']) {
      digitar(screen.getByLabelText('Celular'), invalido)
      await salvar()
      expect(await screen.findByText('Informe um celular com DDD.')).toBeInTheDocument()
      expect(screen.getByLabelText('Celular')).toHaveAccessibleDescription('Informe um celular com DDD.')
    }
    expect(putsDaConfig()).toHaveLength(0)

    digitar(screen.getByLabelText('Celular'), '(11) 99988-7766')
    await salvar()
    await waitFor(() => expect(putsDaConfig()).toHaveLength(1))
    expect(putsDaConfig()[0].contato).toEqual({ tipo: 'whatsapp', valor: '11999887766' })
    expect(screen.queryByText('Informe um celular com DDD.')).not.toBeInTheDocument()
  })

  it('link sem https não salva e link com https vai no corpo', async () => {
    await abrirAparencia()
    await escolherContato('Link')
    for (const invalido of ['http://x.com', 'x.com', '']) {
      digitar(screen.getByLabelText('Endereço do link'), invalido)
      await salvar()
      expect(await screen.findByText('O link precisa começar com https://.')).toBeInTheDocument()
      expect(screen.getByLabelText('Endereço do link')).toHaveAccessibleDescription('O link precisa começar com https://.')
    }
    expect(putsDaConfig()).toHaveLength(0)

    digitar(screen.getByLabelText('Endereço do link'), 'https://exemplo.com/fale')
    await salvar()
    await waitFor(() => expect(putsDaConfig()).toHaveLength(1))
    expect(putsDaConfig()[0].contato).toEqual({ tipo: 'link', valor: 'https://exemplo.com/fale' })
  })

  it('escolher o logo envia pelo caminho das imagens e mostra a prévia', async () => {
    await abrirAparencia(configBase({ logo_url: '' }))
    expect(within(logo()).queryByRole('img', { name: 'Prévia do logo' })).not.toBeInTheDocument()
    const arquivo = new File(['abc'], 'logo.png', { type: 'image/png' })
    await userEvent.upload(screen.getByLabelText('Escolher logo'), arquivo)

    // A public_url ainda não existe quando o envio termina: a prévia é o próprio arquivo.
    const previa = await within(logo()).findByRole('img', { name: 'Prévia do logo' })
    expect(previa).toHaveAttribute('src', BLOB)
    expect(criarBlob).toHaveBeenCalledWith(arquivo)

    const [pedido] = chamadasA('/admin/blog/media/upload-url', 'POST')
    expect(JSON.parse(pedido[1].body as string)).toEqual({ filename: 'logo.png', content_type: 'image/png', size: arquivo.size })
    const [envio] = chamadasA(URL_DO_ENVIO, 'PUT')
    expect(envio[1].body).toBe(arquivo)
    expect(new Headers(envio[1].headers).get('Content-Type')).toBe('image/png')

    await salvar()
    await waitFor(() => expect(putsDaConfig()).toHaveLength(1))
    expect(putsDaConfig()[0].logo_url).toBe(URL_PUBLICA)
  })

  it('Remover logo limpa o campo', async () => {
    await abrirAparencia()
    await userEvent.click(within(logo()).getByRole('button', { name: 'Remover logo' }))
    expect(within(logo()).queryByRole('img', { name: 'Prévia do logo' })).not.toBeInTheDocument()
    await salvar()
    await waitFor(() => expect(putsDaConfig()).toHaveLength(1))
    expect(putsDaConfig()[0].logo_url).toBe('')
  })

  it('a prévia fica no arquivo até o HEAD da public_url dar 200 e então passa a ser a public_url', async () => {
    await abrirAparencia(configBase({ logo_url: '' }))
    await escolherLogo()
    await waitFor(() => expect(previaDoLogo()).toHaveAttribute('src', BLOB))
    await waitFor(() => expect(cabecas.map((c) => c.url)).toEqual([URL_PUBLICA]))
    expect(liberarBlob).not.toHaveBeenCalled()

    // 404: a imagem ainda não existe, a prévia segue no arquivo.
    await responderCabeca(URL_PUBLICA, 404)
    expect(previaDoLogo()).toHaveAttribute('src', BLOB)
    expect(liberarBlob).not.toHaveBeenCalled()

    // A vigia consulta de novo a cada segundo; 200: a imagem existe.
    await waitFor(() => expect(cabecas).toHaveLength(2), { timeout: 3000 })
    await responderCabeca(URL_PUBLICA, 200)
    await waitFor(() => expect(previaDoLogo()).toHaveAttribute('src', URL_PUBLICA))
    expect(liberarBlob).toHaveBeenCalledWith(BLOB)

    await salvar()
    await waitFor(() => expect(putsDaConfig()).toHaveLength(1))
    expect(putsDaConfig()[0].logo_url).toBe(URL_PUBLICA)
  })

  it('logo salvo cuja imagem ainda não existe mostra o aviso de preparo, não a imagem quebrada', async () => {
    await abrirAparencia()
    fireEvent.error(previaDoLogo())
    expect(within(logo()).getByRole('img', { name: 'A imagem está sendo preparada.' })).toBeInTheDocument()
    expect(within(logo()).queryByRole('img', { name: 'Prévia do logo' })).not.toBeInTheDocument()
    expect(within(logo()).getByRole('button', { name: 'Remover logo' })).toBeInTheDocument()
  })

  it('escolher outro logo antes do primeiro ficar pronto troca a prévia e libera a anterior', async () => {
    criarBlob.mockReturnValueOnce('blob:a').mockReturnValueOnce('blob:b')
    await abrirAparencia(configBase({ logo_url: '' }))
    await escolherLogo('a.png')
    await waitFor(() => expect(previaDoLogo()).toHaveAttribute('src', 'blob:a'))
    publicaDaVez = URL_PUBLICA_2
    await escolherLogo('b.png')
    await waitFor(() => expect(previaDoLogo()).toHaveAttribute('src', 'blob:b'))
    expect(liberarBlob).toHaveBeenCalledWith('blob:a')

    // O HEAD do primeiro envio dá 200 tarde: a prévia do segundo fica onde está.
    await responderCabeca(URL_PUBLICA, 200)
    expect(previaDoLogo()).toHaveAttribute('src', 'blob:b')
    expect(liberarBlob).not.toHaveBeenCalledWith('blob:b')

    await responderCabeca(URL_PUBLICA_2, 200)
    await waitFor(() => expect(previaDoLogo()).toHaveAttribute('src', URL_PUBLICA_2))
    expect(liberarBlob).toHaveBeenCalledWith('blob:b')

    await salvar()
    await waitFor(() => expect(putsDaConfig()).toHaveLength(1))
    expect(putsDaConfig()[0].logo_url).toBe(URL_PUBLICA_2)
  })

  it('Remover logo logo depois de escolher libera o arquivo local e a prévia não volta', async () => {
    await abrirAparencia(configBase({ logo_url: '' }))
    await escolherLogo()
    await waitFor(() => expect(previaDoLogo()).toHaveAttribute('src', BLOB))

    await userEvent.click(within(logo()).getByRole('button', { name: 'Remover logo' }))
    expect(liberarBlob).toHaveBeenCalledWith(BLOB)
    expect(within(logo()).queryByRole('img')).not.toBeInTheDocument()

    await responderCabeca(URL_PUBLICA, 200)
    expect(within(logo()).queryByRole('img')).not.toBeInTheDocument()
    await salvar()
    await waitFor(() => expect(putsDaConfig()).toHaveLength(1))
    expect(putsDaConfig()[0].logo_url).toBe('')
  })

  it('sair da tela libera o arquivo local da prévia', async () => {
    await abrirAparencia(configBase({ logo_url: '' }))
    await escolherLogo()
    await waitFor(() => expect(previaDoLogo()).toHaveAttribute('src', BLOB))
    expect(liberarBlob).not.toHaveBeenCalled()

    cleanup()
    expect(liberarBlob).toHaveBeenCalledWith(BLOB)
  })

  it('sair da tela com o envio do logo em andamento não deixa vigia nem arquivo local', async () => {
    // O PUT do arquivo fica pendente até o teste responder.
    let terminarEnvio: (status: number) => void = () => {}
    const padrao = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation((url: unknown, init: RequestInit = {}) => {
      if (caminho(url) === URL_DO_ENVIO) {
        return new Promise<Response>((resolve) => {
          terminarEnvio = (status) => resolve(new Response(null, { status }))
        })
      }
      return padrao(url, init)
    })
    await abrirAparencia(configBase({ logo_url: '' }))
    await escolherLogo()
    await waitFor(() => expect(chamadasA(URL_DO_ENVIO, 'PUT')).toHaveLength(1))

    cleanup()
    await act(async () => {
      terminarEnvio(200)
      await new Promise((r) => setTimeout(r, 1500))
    })
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'HEAD')).toHaveLength(0)
    expect(criarBlob).not.toHaveBeenCalled()
  })

  it('Salvar aparência manda os cinco campos e confirma', async () => {
    await abrirAparencia()
    await salvar()
    expect(await screen.findByText('Aparência salva. O blog mostra a mudança em até 2 minutos.')).toBeInTheDocument()
    expect(putsDaConfig()).toHaveLength(1)
    expect(Object.keys(putsDaConfig()[0]).sort()).toEqual(['contato', 'descricao', 'logo_url', 'theme_id', 'titulo'])
    expect(putsDaConfig()[0]).toEqual({
      titulo: 'Meu Blog',
      descricao: 'Receitas simples',
      logo_url: 'https://cdn.example/logo.png',
      contato: null,
      theme_id: 't1',
    })
  })

  it('400 com campo mostra o motivo no campo', async () => {
    await abrirAparencia()
    digitar(titulo(), 'Título digitado')
    const casos: [string, string, () => HTMLElement][] = [
      ['titulo', 'Dê um título de até 60 caracteres.', () => within(screen.getByRole('form', { name: 'Aparência' })).getByLabelText('Título do blog')],
      ['descricao', 'Use até 160 caracteres.', descricao],
      ['contato', 'Confira o contato informado.', botaoDeContato],
      ['logo_url', 'Envie o logo de novo.', logo],
    ]
    let anterior: string | null = null
    for (const [campo, motivo, elemento] of casos) {
      respostaDoPut = () => json(400, { error: 'config_invalida', campo })
      await salvar()
      expect(await screen.findByText(motivo)).toBeInTheDocument()
      if (campo === 'titulo' || campo === 'descricao') expect(elemento()).toHaveAccessibleDescription(motivo)
      else expect(within(elemento()).getByText(motivo)).toBeInTheDocument()
      if (anterior) expect(screen.queryByText(anterior)).not.toBeInTheDocument()
      anterior = motivo
    }
    expect(titulo()).toHaveValue('Título digitado')
    expect(screen.queryByText('Aparência salva. O blog mostra a mudança em até 2 minutos.')).not.toBeInTheDocument()
  })

  it('outro erro mostra a mensagem e mantém o digitado', async () => {
    await abrirAparencia()
    digitar(titulo(), 'Título digitado')
    digitar(descricao(), 'Descrição digitada')
    await escolherContato('WhatsApp')
    digitar(screen.getByLabelText('Celular'), '11999887766')
    await userEvent.upload(screen.getByLabelText('Escolher logo'), new File(['abc'], 'logo.png', { type: 'image/png' }))
    await within(logo()).findByRole('img', { name: 'Prévia do logo' })

    function mantido() {
      expect(titulo()).toHaveValue('Título digitado')
      expect(descricao()).toHaveValue('Descrição digitada')
      expect(screen.getByLabelText('Celular')).toHaveValue('11999887766')
      expect(within(logo()).getByRole('img', { name: 'Prévia do logo' })).toHaveAttribute('src', BLOB)
    }

    respostaDoPut = () => json(500, { error: 'falha_interna' })
    await salvar()
    expect(await screen.findByRole('alert')).toHaveTextContent('falha_interna')
    mantido()

    respostaDoPut = () => json(403, { error: 'sem_permissao', permissao: 'blog.config.gerir' })
    await salvar()
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_SEM_PERMISSAO))
    mantido()
  })

  it('endereço só para leitura', async () => {
    const secao = await abrirAparencia()
    expect(within(secao).getByText(ENDERECO)).toBeInTheDocument()
    expect(within(secao).getByText('O endereço não pode ser mudado.')).toBeInTheDocument()
    expect(screen.queryByDisplayValue(ENDERECO)).not.toBeInTheDocument()
    for (const campo of within(secao).queryAllByRole('textbox')) expect(campo).not.toHaveValue(ENDERECO)
  })

  it('salvar, reabrir e salvar devolve o mesmo corpo', async () => {
    await abrirAparencia(configBase({ contato: null }))
    digitar(titulo(), '  Meu blog  ')
    digitar(descricao(), '  Novidades  ')
    await escolherContato('Link')
    digitar(screen.getByLabelText('Endereço do link'), 'https://exemplo.com/fale')
    await salvar()
    await waitFor(() => expect(putsDaConfig()).toHaveLength(1))
    const resposta = (await (await respostaDoPutDe(putsDaConfig()[0])).json()) as ConfigDaApi

    cleanupTela()
    configPorEmpresa['tenant-1'] = resposta
    renderTela()
    await screen.findByRole('form', { name: 'Aparência' })
    expect(titulo()).toHaveValue('Meu blog')
    expect(descricao()).toHaveValue('Novidades')
    expect(screen.getByLabelText('Endereço do link')).toHaveValue('https://exemplo.com/fale')
    await salvar()
    await waitFor(() => expect(putsDaConfig()).toHaveLength(2))
    expect(putsDaConfig()[1]).toEqual(putsDaConfig()[0])
  })

  it('salvar em andamento não duplica o PUT', async () => {
    let liberar: (r: Response) => void = () => {}
    respostaDoPut = () => new Promise<Response>((resolve) => { liberar = resolve })
    await abrirAparencia()
    const botao = screen.getByRole('button', { name: 'Salvar aparência' })
    await userEvent.click(botao)
    await userEvent.click(botao)
    await waitFor(() => expect(botao).toBeDisabled())
    expect(putsDaConfig()).toHaveLength(1)

    await act(async () => liberar(json(200, configBase())))
    await waitFor(() => expect(botao).toBeEnabled())
    expect(putsDaConfig()).toHaveLength(1)
  })

  it('trocar de empresa recomeça a aparência', async () => {
    await abrirAparencia()
    digitar(titulo(), 'Digitado na primeira')
    act(() => useAuthStore.setState({ activeTenantId: 'tenant-2' }))
    expect(await screen.findByDisplayValue('Loja Dois')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('Digitado na primeira')).not.toBeInTheDocument()
  })
})

// Resposta que o PUT deu ao corpo enviado (o que a tela do próximo acesso lê).
async function respostaDoPutDe(corpo: Corpo) {
  return respostaDoPut(corpo, 'tenant-1')
}

function cleanupTela() {
  cleanup()
}
