import { render } from '@testing-library/react'
import { vi } from 'vitest'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import type { MeusAcessos, Post } from '@/lib/api'

// Apoio dos testes do editor com IA: monta a tela com a API mockada pelo padrão
// vi.mock('@/lib/api') e troca o fetch global para as três rotas /admin/blog/ia.

export function acessos(blog: string[]): MeusAcessos {
  return {
    tenant_id: 'tenant-1',
    operador: false,
    ferramentas: [{ id: 'blog', nome: 'Blog', contratada: true, papel: { id: 'p-x', nome: 'Papel', sistema: false, implicito: false }, permissoes: blog }],
  }
}

export function tokenCom(sub: string): string {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  return `${b64({ alg: 'none' })}.${b64({ sub })}.sig`
}

export function umPost(extra: Partial<Post> = {}): Post {
  return {
    id: 'post-1',
    title: 'Post',
    slug: 'post',
    excerpt: 'Resumo do post com mais de dez caracteres.',
    status: 'DRAFT',
    author_id: 'sub-ana',
    content_md: 'Texto do post com mais de vinte caracteres.',
    tags: [],
    created_at: '2026-10-01T12:00:00Z',
    updated_at: '2026-10-01T12:00:00Z',
    ...extra,
  }
}

export function comQuery(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

export function json(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })
}

export const RASCUNHO = {
  title: 'Como dormir melhor',
  excerpt: 'Hábitos simples para melhorar o sono todas as noites.',
  content_md: '# Como dormir melhor\n\nUm texto com bastante conteúdo sobre o sono.',
  seo: { meta_title: 'Como dormir melhor | Blog', meta_description: 'Dicas práticas para dormir melhor.' },
}

export interface Chamada {
  metodo: string
  caminho: string
  corpo: Record<string, unknown> | undefined
  signal: AbortSignal | null | undefined
}

type Resposta = Response | Promise<Response>
type Rota = (chamada: Chamada) => Resposta

export interface Rotas {
  situacao?: Rota | Resposta
  rascunho?: Rota | Resposta
  trecho?: Rota | Resposta
}

// Troca o fetch: o cliente e o fetchWithAuth reais rodam por cima.
export function stubIa(rotas: Rotas) {
  const chamadas: Chamada[] = []
  const fetchMock = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    const caminho = new URL(String(url)).pathname
    const metodo = (init?.method ?? 'GET').toUpperCase()
    const corpo = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined
    const chamada: Chamada = { metodo, caminho, corpo, signal: init?.signal }
    chamadas.push(chamada)
    const rota =
      caminho === '/admin/blog/ia' ? rotas.situacao
      : caminho === '/admin/blog/ia/rascunho' ? rotas.rascunho
      : caminho === '/admin/blog/ia/trecho' ? rotas.trecho
      : undefined
    if (rota === undefined) return Promise.reject(new Error(`fetch sem rota: ${metodo} ${caminho}`))
    return Promise.resolve(typeof rota === 'function' ? rota(chamada) : rota)
  })
  vi.stubGlobal('fetch', fetchMock)
  return {
    chamadas,
    de: (caminho: string, metodo?: string) => chamadas.filter((c) => c.caminho === caminho && (metodo === undefined || c.metodo === metodo)),
  }
}

// Uma resposta que o teste resolve quando quiser; o fetch não honra o abort (a resposta "chega depois").
export function pendente() {
  let resolver!: (r: Response) => void
  const resposta = new Promise<Response>((resolve) => {
    resolver = resolve
  })
  return { resposta, resolver }
}

// Um fetch que não responde nunca e rejeita com AbortError quando o signal aborta.
export function semResposta(chamada: Chamada): Promise<Response> {
  return new Promise<Response>((_, rejeitar) => {
    chamada.signal?.addEventListener('abort', () => rejeitar(new DOMException('Aborted', 'AbortError')))
  })
}
