import { useAuthStore, Tenant } from '@/store/useAuthStore';
import { redirectToHostedUI } from '@/lib/pkce';
import type { ResumoDeCobranca } from '@/types/cobranca';
import type { EstadoDaImagem } from '@/lib/estadoDaImagem';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

export interface PapelResumo {
  id: string;
  nome: string;
  sistema: boolean;
  implicito: boolean;
}

export interface AcessoFerramenta {
  id: string;
  nome: string;
  contratada: boolean;
  papel: PapelResumo | null;
  permissoes: string[];
}

export interface MeusAcessos {
  tenant_id: string;
  operador: boolean;
  ferramentas: AcessoFerramenta[];
}

export class ErroDaApi extends Error {
  status: number;
  permissao?: string;
  motivo?: string;
  // 400 config_invalida: o campo que a API recusou.
  campo?: string;

  constructor(message: string, status: number, permissao?: string, motivo?: string, campo?: string) {
    super(message);
    this.name = 'ErroDaApi';
    this.status = status;
    this.permissao = permissao;
    this.motivo = motivo;
    this.campo = campo;
  }
}

// 403 com motivo "cobranca" (conta bloqueada por fatura em atraso): a tela de
// bloqueio ouve este evento e se mostra no lugar da ferramenta (RF2-61).
export const EVENTO_COBRANCA_BLOQUEADA = 'unum:cobranca-bloqueada';

export const MENSAGEM_SEM_PERMISSAO = 'Você não tem permissão para fazer isso nesta empresa.';
export const MENSAGEM_COTA_DE_IMAGENS = 'Seu blog chegou aos 500 MB de imagens do plano gratuito.';
export const MENSAGEM_CAPA_RECUSADA = 'A capa deste post não pôde ser usada. Troque a capa antes de publicar.';
export const MENSAGEM_MODO_FORA_DO_PLANO = 'Aprovar antes de publicar faz parte dos planos pagos.';

// 403 com permissão nomeada vira a frase fixa; o resto usa a mensagem do erro.
export function mensagemDeErro(err: unknown, padrao: string): string {
  const bruto = err as { status?: unknown; permissao?: unknown; message?: unknown } | null;
  if (bruto?.status === 403 && typeof bruto.permissao === 'string' && bruto.permissao.length > 0) {
    return MENSAGEM_SEM_PERMISSAO;
  }
  return typeof bruto?.message === 'string' && bruto.message ? bruto.message : padrao;
}

export function ehCapaRecusada(err: unknown): boolean {
  const bruto = err as { status?: unknown; message?: unknown } | null;
  return bruto?.status === 409 && bruto.message === MENSAGEM_CAPA_RECUSADA;
}

async function fetchWithAuth(path: string, options: RequestInit = {}) {
  const token = useAuthStore.getState().token;
  const headers = new Headers(options.headers);

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  
  const activeTenantId = useAuthStore.getState().activeTenantId;
  if (activeTenantId) {
    headers.set('X-Tenant-ID', activeTenantId);
  }

  headers.set('Content-Type', 'application/json');

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    if (response.status === 401) {
      useAuthStore.getState().logout();
      // TASK-FE-BLOG-003: não existe mais página /login própria do app.
      void redirectToHostedUI(window.location.pathname);
    }
    const errData = await response.json().catch(() => ({}));
    const permissao = typeof errData.permissao === 'string' ? errData.permissao : undefined;
    const motivo = typeof errData.motivo === 'string' ? errData.motivo : undefined;
    const campo = typeof errData.campo === 'string' ? errData.campo : undefined;
    if (response.status === 403 && motivo === 'cobranca') {
      window.dispatchEvent(new CustomEvent(EVENTO_COBRANCA_BLOQUEADA));
    }
    // 409 capa_recusada: a API não publica post cuja capa o otimizador recusou.
    if (response.status === 409 && errData.error === 'capa_recusada') {
      throw new ErroDaApi(MENSAGEM_CAPA_RECUSADA, 409);
    }
    throw new ErroDaApi(errData.error || `HTTP error! status: ${response.status}`, response.status, permissao, motivo, campo);
  }

  // 204 (apagar comentário) não traz corpo.
  if (response.status === 204) return undefined;

  return response.json();
}

export interface Post {
  id: string;
  title: string;
  slug: string;
  content_md?: string;
  excerpt: string;
  cover_image_url?: string;
  video_url?: string;
  tags?: string[];
  status: 'DRAFT' | 'PUBLISHED';
  comments_enabled?: boolean;
  author_id: string;
  published_at?: string;
  // Só leitura: onde o post já foi publicado (a API ignora `redes` no POST e no PUT).
  redes?: { facebook?: RedeDoPost; instagram?: RedeDoPost };
  created_at: string;
  updated_at: string;
}

export interface RedeDoPost {
  publicado_em?: string;
  id?: string;
}

export const blogApi = {
  listTenants: async (service?: string): Promise<Tenant[]> => {
    const query = service ? `?service=${service}` : '';
    return fetchWithAuth(`/me/tenants${query}`);
  },

  listPosts: async (status?: string, limit = 10, lastKey?: string): Promise<{ posts: Post[]; last_key: string }> => {
    let query = `?limit=${limit}`;
    if (status) query += `&status=${status}`;
    if (lastKey) query += `&last_key=${encodeURIComponent(lastKey)}`;
    return fetchWithAuth(`/admin/blog/posts${query}`);
  },

  getPost: async (id: string): Promise<Post> => {
    return fetchWithAuth(`/admin/blog/posts/${id}`);
  },

  createPost: async (post: Partial<Post>): Promise<Post> => {
    return fetchWithAuth('/admin/blog/posts', {
      method: 'POST',
      body: JSON.stringify(post),
    });
  },

  updatePost: async (id: string, post: Partial<Post>): Promise<Post> => {
    return fetchWithAuth(`/admin/blog/posts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(post),
    });
  },

  deletePost: async (id: string): Promise<{ message: string }> => {
    return fetchWithAuth(`/admin/blog/posts/${id}`, {
      method: 'DELETE',
    });
  },

  publishPost: async (id: string): Promise<{ message: string }> => {
    return fetchWithAuth(`/admin/blog/posts/${id}/publish`, {
      method: 'POST',
    });
  },

  unpublishPost: async (id: string): Promise<{ message: string }> => {
    return fetchWithAuth(`/admin/blog/posts/${id}/unpublish`, {
      method: 'POST',
    });
  },

  getUploadURL: async (filename: string, contentType: string, size: number): Promise<{ url: string, public_url: string, media_id?: string }> => {
    let data;
    try {
      data = await fetchWithAuth('/admin/blog/media/upload-url', {
        method: 'POST',
        body: JSON.stringify({ filename, content_type: contentType, size }),
      });
    } catch (err) {
      // 409 cota_de_imagens: o blog gratuito chegou ao limite de imagens.
      if (err instanceof ErroDaApi && err.status === 409 && err.message === 'cota_de_imagens') {
        throw new ErroDaApi(MENSAGEM_COTA_DE_IMAGENS, 409);
      }
      throw err;
    }
    return { url: data.upload_url, public_url: data.public_url, media_id: data.media_id };
  },

  // O resultado do otimizador para uma imagem enviada: processando, pronta, recusada ou erro.
  getEstadoDaImagem: async (mediaId: string): Promise<EstadoDaImagem> => {
    const data = await fetchWithAuth(`/admin/blog/media/${encodeURIComponent(mediaId)}`);
    return { status: data.status, motivo: data.motivo };
  },
};
// IA do editor (GET/POST /admin/blog/ia...): situação da conta e rascunho do post.
export interface SituacaoDaIa {
  disponivel: boolean;
  motivo?: string;
}

export interface RascunhoDaIa {
  title: string;
  excerpt: string;
  content_md: string;
  seo: { meta_title: string; meta_description: string };
}

export type PedidoDeTrecho = 'melhorar' | 'encurtar' | 'expandir' | 'simplificar' | 'livre';

export interface TrechoDaIa {
  texto: string;
}

export const iaApi = {
  situacao: (): Promise<SituacaoDaIa> => fetchWithAuth('/admin/blog/ia'),

  rascunho: (corpo: { tema: string; palavras_chave: string[] }, signal?: AbortSignal): Promise<RascunhoDaIa> =>
    fetchWithAuth('/admin/blog/ia/rascunho', { method: 'POST', body: JSON.stringify(corpo), signal }),

  trecho: (corpo: { trecho: string; pedido: PedidoDeTrecho; instrucao: string }, signal?: AbortSignal): Promise<TrechoDaIa> =>
    fetchWithAuth('/admin/blog/ia/trecho', { method: 'POST', body: JSON.stringify(corpo), signal }),
};

export interface PendingTermItem {
  type: string;
  term_id: string;
  term_name: string;
  required_version: number;
  can_accept: boolean;
  document_url: string;
}

export interface TermsStatusResponse {
  pending: PendingTermItem[];
}

export const termsApi = {
  getStatus: (): Promise<TermsStatusResponse> => fetchWithAuth('/me/terms/status'),
};

// GET/PUT /admin/blog/config: modo dos comentários do blog e quantos comentários
// novos esperam o moderador.
export type ModoDeComentarios = 'desligados' | 'publicar' | 'aprovar';

export interface ConfigDoBlog {
  comentarios_modo: ModoDeComentarios;
  comentarios_novos: number;
  // Blog gratuito: endereço em unumblog.app ("" no blog dentro do site).
  endereco?: string;
  gratuito?: boolean;
  imagens_usadas_bytes?: number;
  // Aparência do blog gratuito (cabeçalho).
  titulo?: string;
  descricao?: string;
  logo_url?: string;
  contato?: ContatoDoBlog | null;
  // Tema do blog gratuito (id do catálogo das páginas); sem o campo vale t1.
  theme_id?: string;
}

export type ContatoDoBlog = { tipo: 'whatsapp' | 'link'; valor: string };

export interface AparenciaDoBlog {
  titulo: string;
  descricao: string;
  logo_url: string;
  contato: ContatoDoBlog | null;
  theme_id: string;
}

// POST /admin/blog/presenca: registra que o dono entrou no painel (blog gratuito).
export const presencaApi = {
  registrar: (): Promise<void> => fetchWithAuth('/admin/blog/presenca', { method: 'POST' }),
};

export const configApi = {
  get: (): Promise<ConfigDoBlog> => fetchWithAuth('/admin/blog/config'),

  put: (comentarios_modo: ModoDeComentarios): Promise<ConfigDoBlog> =>
    fetchWithAuth('/admin/blog/config', { method: 'PUT', body: JSON.stringify({ comentarios_modo }) }),

  putAparencia: (aparencia: AparenciaDoBlog): Promise<ConfigDoBlog> =>
    fetchWithAuth('/admin/blog/config', { method: 'PUT', body: JSON.stringify(aparencia) }),
};

// /admin/blog/comentarios: a fila de moderação do blog.
export type SituacaoDaLista = 'esperando' | 'publicados' | 'recusados';

export interface RespostaDoComentario {
  texto: string;
  criado_em: string;
}

export interface Comentario {
  id: string;
  nome: string;
  email: string;
  texto: string;
  criado_em: string;
  situacao: string;
  post: { id: string; title: string };
  resposta: RespostaDoComentario | null;
}

export interface PaginaDeComentarios {
  itens: Comentario[];
  cursor: string | null;
}

const caminhoDoComentario = (id: string) => `/admin/blog/comentarios/${encodeURIComponent(id)}`;

export const comentariosApi = {
  listar: (situacao: SituacaoDaLista, cursor?: string | null): Promise<PaginaDeComentarios> => {
    let query = `?situacao=${situacao}`;
    if (cursor) query += `&cursor=${encodeURIComponent(cursor)}`;
    return fetchWithAuth(`/admin/blog/comentarios${query}`);
  },

  vistos: (): Promise<{ comentarios_novos: number }> =>
    fetchWithAuth('/admin/blog/comentarios/vistos', { method: 'POST' }),

  aprovar: (id: string): Promise<Comentario> =>
    fetchWithAuth(`${caminhoDoComentario(id)}/aprovar`, { method: 'POST' }),

  recusar: (id: string): Promise<Comentario> =>
    fetchWithAuth(`${caminhoDoComentario(id)}/recusar`, { method: 'POST' }),

  apagar: (id: string): Promise<void> => fetchWithAuth(caminhoDoComentario(id), { method: 'DELETE' }),

  responder: (id: string, texto: string): Promise<Comentario> =>
    fetchWithAuth(`${caminhoDoComentario(id)}/resposta`, { method: 'PUT', body: JSON.stringify({ texto }) }),

  apagarResposta: (id: string): Promise<Comentario> =>
    fetchWithAuth(`${caminhoDoComentario(id)}/resposta`, { method: 'DELETE' }),
};

// /admin/blog/redes: a conexão do blog com o Facebook e o Instagram, e a publicação
// de um post nelas.
export interface SituacaoDasRedes {
  disponivel: boolean;
  // "" quando disponível; senão flag, plano ou config.
  motivo?: string;
  meta_app_id?: string;
  meta?: { conectada: boolean; caida: boolean; pagina: string; instagram: string };
}

export interface PaginaDaMeta {
  id: string;
  nome: string;
  instagram: string;
}

export interface RespostaDeConectar {
  conectada: boolean;
  paginas?: PaginaDaMeta[];
}

export interface RedesDoPost {
  facebook: { conectado: boolean; publicado_em?: string | null };
  instagram: { conectado: boolean; publicado_em?: string | null; capa_pronta: boolean };
  legendas: { facebook: string; instagram: string };
}

export type PedidoDeRede = { legenda: string } | null;

export interface PedidoDePublicarNasRedes {
  chave: string;
  facebook: PedidoDeRede;
  instagram: PedidoDeRede;
}

export type ResultadoDaRede = { ok: true; url?: string } | { ok: false; erro: string } | null;

export interface ResultadoDePublicarNasRedes {
  facebook: ResultadoDaRede;
  instagram: ResultadoDaRede;
}

export const redesApi = {
  situacao: (): Promise<SituacaoDasRedes> => fetchWithAuth('/admin/blog/redes'),

  conectar: (code: string, redirect_uri: string): Promise<RespostaDeConectar> =>
    fetchWithAuth('/admin/blog/redes/meta/conectar', { method: 'POST', body: JSON.stringify({ code, redirect_uri }) }),

  escolherPagina: (page_id: string): Promise<SituacaoDasRedes> =>
    fetchWithAuth('/admin/blog/redes/meta/pagina', { method: 'PUT', body: JSON.stringify({ page_id }) }),

  desconectar: (): Promise<void> => fetchWithAuth('/admin/blog/redes/meta', { method: 'DELETE' }),

  doPost: (id: string): Promise<RedesDoPost> => fetchWithAuth(`/admin/blog/posts/${encodeURIComponent(id)}/redes`),

  publicar: (id: string, pedido: PedidoDePublicarNasRedes): Promise<ResultadoDePublicarNasRedes> =>
    fetchWithAuth(`/admin/blog/posts/${encodeURIComponent(id)}/redes`, { method: 'POST', body: JSON.stringify(pedido) }),
};

export const acessosApi = {
  get: (): Promise<MeusAcessos> => fetchWithAuth('/me/acessos'),
};

// GET /me/cobranca da empresa ativa (X-Tenant-ID por fetchWithAuth), RF2-60.
export const cobrancaApi = {
  resumo: (): Promise<ResumoDeCobranca> => fetchWithAuth('/me/cobranca'),
};

