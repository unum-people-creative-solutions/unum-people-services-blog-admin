'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Plus,
  Search,
  Trash2,
  Edit3,
  Upload,
  EyeOff,
  Tag,
  Calendar,
  FileText,
  CheckCircle,
  Clock,
  AlertTriangle,
  Share2,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { blogApi, MENSAGEM_CAPA_RECUSADA, mensagemDeErro, Post } from '@/lib/api';
import { useAcessosDoBlog } from '@/hooks/useAcessosDoBlog';
import { isRefusedImageUrl, isSessionImageUrl, waitForSessionImages } from '@/lib/sessionImageUrls';
import TenantSwitcher from '@/components/TenantSwitcher';
import MenuDoPainel from '@/components/MenuDoPainel';
import EnderecoDoBlog from '@/components/EnderecoDoBlog';
import { useConfigDoBlog } from '@/hooks/useConfigDoBlog';
import { useRedesDoBlog } from '@/hooks/useRedesDoBlog';
import PublicarNasRedes from '@/components/blog/PublicarNasRedes';
import { UpLoader } from '@/components/UpLoader';
import { NOME_DA_REDE, haRedeParaPublicar, lerSeHaRedeParaPublicar } from '@/lib/redes';
import { useAuthStore } from '@/store/useAuthStore';

/**
 * Ids dos posts com uma chamada em andamento. A mutação do useMutation é uma só para a lista inteira
 * e `variables` guarda só a última chamada: com a de um post pendente, a de outro tira o primeiro daí.
 * Cada post entra no `onMutate` e sai no `onSettled`.
 */
function useIdsEmAndamento() {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  const entrou = (id: string) => setIds((atuais) => new Set(atuais).add(id));
  const saiu = (id: string) =>
    setIds((atuais) => {
      const restantes = new Set(atuais);
      restantes.delete(id);
      return restantes;
    });
  return { ids, entrou, saiu };
}

export default function PostsPage() {
  const queryClient = useQueryClient();
  const { activeTenantId } = useAuthStore();
  // pode() já vem false enquanto carrega ou se a leitura falhou.
  const { carregando, erro, pode, podeEditarPost } = useAcessosDoBlog();
  const { data: config } = useConfigDoBlog();
  const endereco = config?.endereco ?? '';
  const haRedes = haRedeParaPublicar(useRedesDoBlog().data);
  // Post cuja janela "Publicar nas redes" está aberta.
  const [postDasRedes, setPostDasRedes] = useState<string | null>(null);
  const semAcessoAoBlog = !carregando && !erro && !pode('blog.post.ver');
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DRAFT' | 'PUBLISHED'>('ALL');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  // Erro de deletar/publicar/despublicar — sem isto a mutação falhava (ex:
  // 403 "admin_permission_required") sem nenhum sinal na tela; o post só
  // continuava como estava, e parecia que a ação simplesmente não fazia
  // nada (achado investigando "posts não são publicáveis").
  const [actionError, setActionError] = useState<string | null>(null);
  // Posts cujo publicar espera a capa recém-enviada ficar pronta (até 15 s).
  const [esperandoCapa, setEsperandoCapa] = useState<string[]>([]);
  const publicando = useIdsEmAndamento();
  const despublicando = useIdsEmAndamento();
  const excluindo = useIdsEmAndamento();

  // Debounce do campo de busca
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  // Query para buscar posts
  const { data, isLoading, isError } = useQuery({
    queryKey: ['posts', activeTenantId, statusFilter],
    queryFn: () => {
      const apiStatus = statusFilter === 'ALL' ? undefined : statusFilter;
      return blogApi.listPosts(apiStatus, 50);
    },
    // Erro na leitura: a lista roda. Sem blog.post.ver: não roda.
    enabled: !!activeTenantId && (erro || pode('blog.post.ver')),
  });

  // Mutação para deletar post
  const deleteMutation = useMutation({
    mutationFn: (id: string) => blogApi.deletePost(id),
    onMutate: excluindo.entrou,
    onSettled: (_dados, _erro, id) => excluindo.saiu(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['posts'] });
      setDeleteConfirmId(null);
      setActionError(null);
    },
    onError: (err: Error) => {
      setActionError(mensagemDeErro(err, 'Não foi possível excluir o post.'));
    },
  });

  // Mutação para publicar post
  const publishMutation = useMutation({
    mutationFn: async (id: string) => {
      await blogApi.publishPost(id);
      // Publicado no blog: com rede conectada, a janela abre para o post.
      return (await lerSeHaRedeParaPublicar()) ? id : null;
    },
    onMutate: publicando.entrou,
    onSettled: (_dados, _erro, id) => publicando.saiu(id),
    onSuccess: (idParaAsRedes) => {
      queryClient.invalidateQueries({ queryKey: ['posts'] });
      setActionError(null);
      if (idParaAsRedes) setPostDasRedes(idParaAsRedes);
    },
    onError: (err: Error) => {
      setActionError(mensagemDeErro(err, 'Não foi possível publicar o post.'));
    },
  });

  // Mutação para despublicar post
  const unpublishMutation = useMutation({
    mutationFn: (id: string) => blogApi.unpublishPost(id),
    onMutate: despublicando.entrou,
    onSettled: (_dados, _erro, id) => despublicando.saiu(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['posts'] });
      setActionError(null);
    },
    onError: (err: Error) => {
      setActionError(mensagemDeErro(err, 'Não foi possível despublicar o post.'));
    },
  });

  const posts = data?.posts || [];

  // Filtragem local baseada na busca por titulo
  const filteredPosts = posts.filter((post) =>
    post.title.toLowerCase().includes(debouncedSearch.toLowerCase())
  );

  // Sem filtro nem busca e com endereço: a lista vazia convida ao primeiro post.
  const primeiroPost = !!endereco && searchTerm === '' && statusFilter === 'ALL';

  const handleDelete = (id: string) => {
    deleteMutation.mutate(id);
  };

  // Post cuja ação (publicar, despublicar ou excluir) está em andamento.
  // A espera da capa em preparo conta: o botão já mostra o andamento antes de publishPost ser chamado.
  const emAndamento = (id: string) =>
    esperandoCapa.includes(id) || publicando.ids.has(id) || despublicando.ids.has(id) || excluindo.ids.has(id);
  // Só o botão da ação em andamento mostra o loader e aria-busy; o vizinho do mesmo post só fica desligado.
  const publicarEmAndamento = (id: string) =>
    esperandoCapa.includes(id) || publicando.ids.has(id) || despublicando.ids.has(id);
  const excluirEmAndamento = (id: string) => excluindo.ids.has(id);

  const togglePublish = (post: Post) => {
    if (emAndamento(post.id)) return;
    if (post.status === 'PUBLISHED') {
      unpublishMutation.mutate(post.id);
      return;
    }
    const cover = post.cover_image_url;
    if (isRefusedImageUrl(cover)) {
      setActionError(MENSAGEM_CAPA_RECUSADA);
      return;
    }
    if (!isSessionImageUrl(cover)) {
      publishMutation.mutate(post.id);
      return;
    }
    setEsperandoCapa((ids) => [...ids, post.id]);
    void waitForSessionImages([cover]).then(() => {
      if (isRefusedImageUrl(cover)) setActionError(MENSAGEM_CAPA_RECUSADA);
      else publishMutation.mutate(post.id);
      setEsperandoCapa((ids) => ids.filter((id) => id !== post.id));
    });
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-8 relative">
      <div className="absolute top-0 right-0 w-96 h-96 bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.06),transparent_60%)] pointer-events-none" />

      <div className="max-w-7xl mx-auto space-y-6">

        <MenuDoPainel />

        {/* Header */}
        <div className="space-y-0.5">
          <h1 className="text-2xl font-extrabold tracking-tight text-white flex items-center gap-2.5">
            <FileText className="w-6 h-6 text-accent-400" aria-hidden="true" />
            Gestão de Blog
          </h1>
          <p className="text-slate-400 text-sm">
            Crie, gerencie e publique posts para os seus clientes de forma simplificada.
          </p>
          <EnderecoDoBlog endereco={endereco} />
        </div>

        {/* Tenant Tab Bar + Painel de Conteúdo */}
        <div>
          {/* Abas de Tenant */}
          <TenantSwitcher
            onTenantChange={() => queryClient.invalidateQueries({ queryKey: ['posts'] })}
          />

          {/* Painel conectado às abas */}
          <div className="rounded-b-xl rounded-tr-xl border border-slate-700 bg-slate-900/30 backdrop-blur-md overflow-hidden">
            {semAcessoAoBlog ? (
              <div className="p-16 text-center space-y-3">
                <h2 className="text-lg font-semibold text-white">Você não tem acesso ao Blog nesta empresa</h2>
                <a
                  href={process.env.NEXT_PUBLIC_CUSTOMERS_URL || 'https://customer.unumpeople.com.br'}
                  className="text-sm font-medium text-accent-400 hover:text-accent-300"
                >
                  Abrir o Portal do Cliente
                </a>
              </div>
            ) : (
            <>

            {/* Filtros e Busca */}
            <div className="px-4 py-3 border-b border-slate-800/80 flex flex-col md:flex-row gap-3 items-center">
              <div className="relative flex-1 w-full">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
                <input
                  type="text"
                  aria-label="Buscar post pelo título"
                  placeholder="Buscar post pelo título…"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 bg-slate-950 border border-slate-800 focus:border-accent-500 focus:ring-1 focus:ring-accent-500 rounded-lg text-sm text-slate-100 placeholder-slate-500 outline-none transition"
                />
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto">
                <button
                  onClick={() => setStatusFilter('ALL')}
                  className={`flex-1 md:flex-initial px-4 py-2 text-xs font-semibold rounded-lg border transition ${
                    statusFilter === 'ALL'
                      ? 'bg-slate-800 border-slate-700 text-white'
                      : 'bg-transparent border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  Todos
                </button>
                <button
                  onClick={() => setStatusFilter('PUBLISHED')}
                  className={`flex-1 md:flex-initial px-4 py-2 text-xs font-semibold rounded-lg border transition ${
                    statusFilter === 'PUBLISHED'
                      ? 'bg-green-950/50 border-green-800/40 text-green-400'
                      : 'bg-transparent border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  Publicados
                </button>
                <button
                  onClick={() => setStatusFilter('DRAFT')}
                  className={`flex-1 md:flex-initial px-4 py-2 text-xs font-semibold rounded-lg border transition ${
                    statusFilter === 'DRAFT'
                      ? 'bg-amber-950/50 border-amber-800/40 text-amber-400'
                      : 'bg-transparent border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  Rascunhos
                </button>
              </div>
            </div>

            {actionError && (
              <div
                role="alert"
                className="flex items-center gap-3 px-4 py-3 rounded-lg border border-red-800/40 bg-red-950/50 text-red-400 text-sm"
              >
                <AlertTriangle className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
                <p className="flex-1">{actionError}</p>
                <button
                  onClick={() => setActionError(null)}
                  className="text-red-400/70 hover:text-red-300 text-xs font-semibold"
                >
                  Fechar
                </button>
              </div>
            )}

            {erro && (
              <div
                role="alert"
                className="flex items-center gap-3 px-4 py-3 border-b border-amber-800/40 bg-amber-950/40 text-amber-200 text-sm"
              >
                <AlertTriangle className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
                <p>Não foi possível carregar suas permissões nesta empresa.</p>
              </div>
            )}

            {/* Tabela de Posts */}
            {isLoading ? (
              <div className="p-12 flex flex-col items-center justify-center space-y-3">
                <UpLoader tamanho={56} />
                <p className="text-slate-400 text-sm">Carregando posts...</p>
              </div>
            ) : isError ? (
              <div className="p-12 text-center text-red-400 flex flex-col items-center justify-center space-y-2">
                <AlertTriangle className="w-10 h-10 text-red-500" />
                <p className="font-semibold">Erro ao carregar posts</p>
                <p className="text-xs text-slate-500">Por favor, verifique sua conexão com o servidor.</p>
              </div>
            ) : filteredPosts.length === 0 ? (
              <div className="p-16 text-center text-slate-500 space-y-4 flex flex-col items-center justify-center">
                <FileText className="w-12 h-12 text-slate-700" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-medium text-slate-400">
                    {primeiroPost ? 'Escreva seu primeiro post' : 'Nenhum post encontrado'}
                  </p>
                  {!primeiroPost && (
                  <p className="text-xs max-w-xs leading-relaxed">
                    Você ainda não criou posts ou nenhum post atende aos filtros de pesquisa atuais.
                  </p>
                  )}
                </div>
                {searchTerm === '' && statusFilter === 'ALL' && pode('blog.post.criar') && (
                  <Link
                    href="/posts/new"
                    className="mt-2 inline-flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition text-sm font-medium text-slate-200"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    {endereco ? 'Novo post' : 'Criar meu primeiro Post'}
                  </Link>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse" role="table">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/40 text-xs font-semibold uppercase text-slate-400">
                      <th className="py-4 px-6">Título / Excerpt</th>
                      <th className="py-4 px-6">Status</th>
                      <th className="py-4 px-6">Tags</th>
                      <th className="py-4 px-6">Data de Criação</th>
                      <th className="py-4 px-6 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-slate-300">
                    {filteredPosts.map((post) => (
                      <tr key={post.id} className="hover:bg-slate-900/10 transition">
                        <td className="py-4 px-6 max-w-md">
                          <div className="space-y-1">
                            <p className="font-bold text-white text-base hover:text-accent-400 transition">
                              {podeEditarPost(post) ? (
                                <Link href={`/posts/${post.id}/edit`}>{post.title}</Link>
                              ) : (
                                post.title
                              )}
                            </p>
                            <p className="text-xs text-slate-400 truncate max-w-sm">
                              {post.excerpt || 'Sem resumo disponível.'}
                            </p>
                          </div>
                        </td>
                        <td className="py-4 px-6">
                          {post.status === 'PUBLISHED' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-green-500/10 border border-green-500/20 text-green-400">
                              <CheckCircle className="w-3.5 h-3.5" />
                              Publicado
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/10 border border-amber-500/20 text-amber-400">
                              <Clock className="w-3.5 h-3.5" />
                              Rascunho
                            </span>
                          )}
                          {(post.redes?.facebook || post.redes?.instagram) && (
                            <div className="mt-1.5 flex gap-1">
                              {(['facebook', 'instagram'] as const).map((rede) =>
                                post.redes?.[rede] ? (
                                  <span
                                    key={rede}
                                    role="img"
                                    aria-label={`Publicado no ${NOME_DA_REDE[rede]}`}
                                    title={`Publicado no ${NOME_DA_REDE[rede]}`}
                                    className="inline-flex px-2 py-0.5 rounded bg-slate-800 border border-slate-700/50 text-[10px] font-medium text-slate-300"
                                  >
                                    {NOME_DA_REDE[rede]}
                                  </span>
                                ) : null,
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-4 px-6">
                          <div className="flex flex-wrap gap-1 max-w-xs">
                            {post.tags && post.tags.length > 0 ? (
                              post.tags.map((tag) => (
                                <span
                                  key={tag}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 text-[10px] font-medium text-slate-300 border border-slate-700/50"
                                >
                                  <Tag className="w-2.5 h-2.5 text-slate-400" />
                                  {tag}
                                </span>
                              ))
                            ) : (
                              <span className="text-xs text-slate-600">-</span>
                            )}
                          </div>
                        </td>
                        <td className="py-4 px-6 text-xs text-slate-400 font-medium">
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-slate-500" />
                            {new Date(post.created_at).toLocaleDateString('pt-BR')}
                          </div>
                        </td>
                        <td className="py-4 px-6 text-right space-x-2">
                          {pode('blog.post.publicar') && (
                            <button
                              onClick={() => togglePublish(post)}
                              disabled={emAndamento(post.id)}
                              aria-busy={publicarEmAndamento(post.id) || undefined}
                              aria-label={post.status === 'PUBLISHED' ? 'Mudar para Rascunho' : 'Publicar Post'}
                              title={post.status === 'PUBLISHED' ? 'Mudar para Rascunho' : 'Publicar Post'}
                              className={`p-2 rounded-lg border transition ${
                                post.status === 'PUBLISHED'
                                  ? 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                                  : 'bg-green-950/20 border-green-800/30 text-green-400 hover:bg-green-950/40'
                              }`}
                            >
                              {publicarEmAndamento(post.id) ? (
                                <UpLoader tamanho={18} />
                              ) : post.status === 'PUBLISHED' ? (
                                <EyeOff className="w-4 h-4" aria-hidden="true" />
                              ) : (
                                <Upload className="w-4 h-4" aria-hidden="true" />
                              )}
                            </button>
                          )}
                          {pode('blog.post.publicar') && post.status === 'PUBLISHED' && haRedes && (
                            <button
                              onClick={() => setPostDasRedes(post.id)}
                              aria-label="Publicar nas redes"
                              title="Publicar nas redes"
                              className="p-2 rounded-lg border border-slate-800 bg-slate-950/40 hover:bg-slate-900 text-slate-400 hover:text-accent-400 hover:border-slate-700/80 transition"
                            >
                              <Share2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )}
                          {podeEditarPost(post) && (
                            <Link
                              href={`/posts/${post.id}/edit`}
                              aria-label="Editar Post"
                              title="Editar Post"
                              className="inline-flex p-2 rounded-lg border border-slate-800 bg-slate-950/40 hover:bg-slate-900 text-slate-400 hover:text-accent-400 hover:border-slate-700/80 transition"
                            >
                              <Edit3 className="w-4 h-4" aria-hidden="true" />
                            </Link>
                          )}
                          {pode('blog.post.excluir') && (
                            <button
                              onClick={() => setDeleteConfirmId(post.id)}
                              disabled={emAndamento(post.id)}
                              aria-busy={excluirEmAndamento(post.id) || undefined}
                              aria-label="Excluir Post"
                              title="Excluir Post"
                              className="p-2 rounded-lg border border-slate-850 bg-red-950/10 hover:bg-red-950/40 text-red-500/80 hover:text-red-400 border-red-950/30 hover:border-red-900/60 transition"
                            >
                              {excluirEmAndamento(post.id) ? <UpLoader tamanho={18} /> : <Trash2 className="w-4 h-4" aria-hidden="true" />}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            </>
            )}
          </div>
        </div>
      </div>

      {postDasRedes && (
        <PublicarNasRedes
          postId={postDasRedes}
          aoFechar={() => {
            setPostDasRedes(null);
            queryClient.invalidateQueries({ queryKey: ['posts'] });
          }}
        />
      )}

      {/* Modal de Confirmação de Deleção */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-sm p-6 rounded-2xl bg-slate-900 border border-slate-800/80 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-red-400">
              <div className="p-2 bg-red-500/10 border border-red-500/20 rounded-full">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white">Excluir Post</h3>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed">
              Você tem certeza que deseja excluir permanentemente este post? Esta ação não pode ser desfeita.
            </p>
            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setDeleteConfirmId(null)}
                className="flex-1 px-4 py-2 bg-slate-800 hover:bg-slate-700 active:bg-slate-800 rounded-xl transition text-sm font-medium text-slate-300"
              >
                Cancelar
              </button>
              <button
                onClick={() => handleDelete(deleteConfirmId)}
                disabled={deleteMutation.isPending}
                className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-500 active:bg-red-600 disabled:opacity-60 rounded-xl transition text-sm font-medium text-white shadow-lg shadow-red-950/20 inline-flex items-center justify-center gap-2"
              >
                {deleteMutation.isPending ? (
                  <>
                    <UpLoader tamanho={18} />
                    Excluindo…
                  </>
                ) : (
                  'Excluir'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
