'use client';

import { useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { AlertTriangle, MessageSquare } from 'lucide-react';
import {
  comentariosApi,
  mensagemDeErro,
  type Comentario,
  type ConfigDoBlog,
  type PaginaDeComentarios,
  type SituacaoDaLista,
} from '@/lib/api';
import { useAcessosDoBlog } from '@/hooks/useAcessosDoBlog';
import { chaveDaConfig } from '@/hooks/useConfigDoBlog';
import MenuDoPainel from '@/components/MenuDoPainel';
import TenantSwitcher from '@/components/TenantSwitcher';
import { useAuthStore } from '@/store/useAuthStore';

const ABAS: { valor: SituacaoDaLista; rotulo: string }[] = [
  { valor: 'esperando', rotulo: 'Esperando aprovação' },
  { valor: 'publicados', rotulo: 'Publicados' },
  { valor: 'recusados', rotulo: 'Recusados' },
];

const LIMITE_DA_RESPOSTA = 2000;
const MENSAGEM_MUDOU = 'Este comentário já foi alterado por outra pessoa.';

const BOTAO = 'px-3 py-1.5 rounded-lg border text-xs font-semibold transition disabled:opacity-60';
const BOTAO_NEUTRO = `${BOTAO} bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200`;
const BOTAO_PRIMARIO = `${BOTAO} bg-accent-600 hover:bg-accent-500 border-transparent text-white`;
const BOTAO_PERIGO = `${BOTAO} bg-transparent hover:bg-red-950/50 border-red-800/40 text-red-400`;

const chaveDaLista = (tenantId: string | null, situacao: SituacaoDaLista) => ['comentarios', tenantId, situacao] as const;

type Pagina = InfiniteData<PaginaDeComentarios, string | null>;

type Acao =
  | { tipo: 'aprovar' }
  | { tipo: 'recusar' }
  | { tipo: 'apagar' }
  | { tipo: 'responder'; texto: string }
  | { tipo: 'apagarResposta' };

function motivoDaResposta(texto: string): string | null {
  const limpo = texto.trim();
  if (limpo.length === 0) return 'A resposta não pode ficar vazia.';
  if (Array.from(limpo).length > LIMITE_DA_RESPOSTA) return 'A resposta pode ter no máximo 2.000 caracteres.';
  return null;
}

function CampoDeResposta({
  inicial,
  ocupado,
  onSalvar,
  onCancelar,
}: {
  inicial: string;
  ocupado: boolean;
  onSalvar: (texto: string) => void;
  onCancelar: () => void;
}) {
  const [texto, setTexto] = useState(inicial);
  const [motivo, setMotivo] = useState<string | null>(null);

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        const invalido = motivoDaResposta(texto);
        setMotivo(invalido);
        if (!invalido) onSalvar(texto.trim());
      }}
    >
      <textarea
        aria-label="Resposta"
        value={texto}
        rows={3}
        onChange={(e) => {
          setTexto(e.target.value);
          setMotivo(null);
        }}
        className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-accent-500 focus:ring-1 focus:ring-accent-500 rounded-lg text-sm text-slate-100 outline-none transition"
      />
      {motivo && <p className="text-xs text-red-400">{motivo}</p>}
      <div className="flex items-center gap-2">
        <button type="submit" disabled={ocupado} className={BOTAO_PRIMARIO}>
          Salvar resposta
        </button>
        <button type="button" onClick={onCancelar} className={BOTAO_NEUTRO}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function CartaoDoComentario({
  comentario,
  aba,
  onAgir,
}: {
  comentario: Comentario;
  aba: SituacaoDaLista;
  // Faz a ação na API e acerta a lista; devolve se deu certo.
  onAgir: (acao: Acao) => Promise<boolean>;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [apagando, setApagando] = useState(false);
  const [respondendo, setRespondendo] = useState(false);

  async function agir(acao: Acao) {
    setOcupado(true);
    const ok = await onAgir(acao);
    setOcupado(false);
    return ok;
  }

  const { resposta } = comentario;
  const data = new Date(comentario.criado_em);

  return (
    <article aria-label={`Comentário de ${comentario.nome}`} className="px-6 py-4 space-y-3">
      <div className="flex flex-col md:flex-row md:items-baseline md:justify-between gap-1">
        <p className="text-sm text-slate-200">
          <span className="font-semibold text-white">{comentario.nome}</span>{' '}
          <span className="text-slate-400">{comentario.email}</span>
        </p>
        <p className="text-xs text-slate-400">
          <span>{comentario.post.title}</span>
          {' · '}
          <time dateTime={comentario.criado_em}>
            {data.toLocaleDateString('pt-BR')} {data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          </time>
        </p>
      </div>

      <p className="text-sm text-slate-100 whitespace-pre-wrap break-words">{comentario.texto}</p>

      {resposta && !respondendo && (
        <div className="border-l-2 border-accent-600 pl-3 space-y-1">
          <p className="text-xs font-semibold text-accent-400">Resposta</p>
          <p className="text-sm text-slate-200 whitespace-pre-wrap break-words">{resposta.texto}</p>
        </div>
      )}

      {respondendo && (
        <CampoDeResposta
          inicial={resposta?.texto ?? ''}
          ocupado={ocupado}
          onCancelar={() => setRespondendo(false)}
          onSalvar={(texto) => {
            void agir({ tipo: 'responder', texto }).then((ok) => {
              if (ok) setRespondendo(false);
            });
          }}
        />
      )}

      {apagando ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-slate-200">Apagar este comentário? Isso não pode ser desfeito.</p>
          <button
            type="button"
            disabled={ocupado}
            className={BOTAO_PERIGO}
            onClick={() => {
              void agir({ tipo: 'apagar' }).then((ok) => {
                if (!ok) setApagando(false);
              });
            }}
          >
            Sim, apagar
          </button>
          <button type="button" onClick={() => setApagando(false)} className={BOTAO_NEUTRO}>
            Cancelar
          </button>
        </div>
      ) : (
        !respondendo && (
          <div className="flex flex-wrap items-center gap-2">
            {(aba === 'esperando' || aba === 'recusados') && (
              <button type="button" disabled={ocupado} className={BOTAO_PRIMARIO} onClick={() => void agir({ tipo: 'aprovar' })}>
                Aprovar
              </button>
            )}
            {aba === 'esperando' && (
              <button type="button" disabled={ocupado} className={BOTAO_NEUTRO} onClick={() => void agir({ tipo: 'recusar' })}>
                Recusar
              </button>
            )}
            {aba === 'publicados' && !resposta && (
              <button type="button" disabled={ocupado} className={BOTAO_NEUTRO} onClick={() => setRespondendo(true)}>
                Responder
              </button>
            )}
            {aba === 'publicados' && resposta && (
              <>
                <button type="button" disabled={ocupado} className={BOTAO_NEUTRO} onClick={() => setRespondendo(true)}>
                  Editar resposta
                </button>
                <button type="button" disabled={ocupado} className={BOTAO_NEUTRO} onClick={() => void agir({ tipo: 'apagarResposta' })}>
                  Apagar resposta
                </button>
              </>
            )}
            <button type="button" disabled={ocupado} className={BOTAO_PERIGO} onClick={() => setApagando(true)}>
              Apagar
            </button>
          </div>
        )
      )}
    </article>
  );
}

function ListaDeComentarios({ tenantId }: { tenantId: string | null }) {
  const queryClient = useQueryClient();
  const [aba, setAba] = useState<SituacaoDaLista>('esperando');
  const [aviso, setAviso] = useState<string | null>(null);

  // Abrir a tela zera o número do menu: o "vistos" vai uma vez só.
  const avisouVistos = useRef(false);
  useEffect(() => {
    if (avisouVistos.current) return;
    avisouVistos.current = true;
    void comentariosApi
      .vistos()
      .then(() => {
        queryClient.setQueryData<ConfigDoBlog>(chaveDaConfig(tenantId), (antes) =>
          antes ? { ...antes, comentarios_novos: 0 } : antes,
        );
        // Um GET de configuração que saiu antes do "vistos" ainda pode chegar com o número velho.
        return queryClient.invalidateQueries({ queryKey: chaveDaConfig(tenantId) });
      })
      // O número do menu é só um aviso: se o "vistos" falha, a lista segue valendo.
      .catch(() => undefined);
  }, [queryClient, tenantId]);

  const lista = useInfiniteQuery({
    queryKey: chaveDaLista(tenantId, aba),
    queryFn: ({ pageParam }) => comentariosApi.listar(aba, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (ultima) => ultima.cursor || undefined,
  });

  const itens = lista.data?.pages.flatMap((p) => p.itens) ?? [];

  function trocarItens(situacao: SituacaoDaLista, trocar: (itens: Comentario[]) => Comentario[]) {
    queryClient.setQueryData<Pagina>(chaveDaLista(tenantId, situacao), (antes) =>
      antes ? { ...antes, pages: antes.pages.map((p) => ({ ...p, itens: trocar(p.itens) })) } : antes,
    );
  }

  // O comentário muda de aba: sai desta e a aba de destino é lida de novo ao abrir.
  function mandarPara(id: string, destino: SituacaoDaLista) {
    trocarItens(aba, (itens) => itens.filter((c) => c.id !== id));
    void queryClient.invalidateQueries({ queryKey: chaveDaLista(tenantId, destino) });
  }

  // Faz uma ação do moderador sobre um comentário da aba aberta e acerta a lista.
  async function agir(comentario: Comentario, acao: Acao): Promise<boolean> {
    const { id } = comentario;
    setAviso(null);
    try {
      switch (acao.tipo) {
        case 'aprovar':
          await comentariosApi.aprovar(id);
          mandarPara(id, 'publicados');
          break;
        case 'recusar':
          await comentariosApi.recusar(id);
          mandarPara(id, 'recusados');
          break;
        case 'apagar':
          await comentariosApi.apagar(id);
          trocarItens(aba, (itens) => itens.filter((c) => c.id !== id));
          break;
        case 'responder': {
          const { resposta } = await comentariosApi.responder(id, acao.texto);
          trocarItens(aba, (itens) => itens.map((c) => (c.id === id ? { ...c, resposta } : c)));
          break;
        }
        case 'apagarResposta': {
          const { resposta } = await comentariosApi.apagarResposta(id);
          trocarItens(aba, (itens) => itens.map((c) => (c.id === id ? { ...c, resposta } : c)));
          break;
        }
      }
      return true;
    } catch (err) {
      const { status, message } = (err ?? {}) as { status?: unknown; message?: unknown };
      if (status === 409 && message === 'comentario_mudou') {
        setAviso(MENSAGEM_MUDOU);
        void queryClient.invalidateQueries({ queryKey: chaveDaLista(tenantId, aba) });
      } else {
        setAviso(mensagemDeErro(err, 'Não foi possível concluir a ação.'));
      }
      return false;
    }
  }

  return (
    <div>
      <div role="tablist" aria-label="Situação dos comentários" className="flex items-center gap-2 px-4 py-3 border-b border-slate-800/80">
        {ABAS.map(({ valor, rotulo }) => (
          <button
            key={valor}
            role="tab"
            type="button"
            aria-selected={aba === valor}
            onClick={() => {
              setAba(valor);
              setAviso(null);
            }}
            className={`px-4 py-2 text-xs font-semibold rounded-lg border transition ${
              aba === valor
                ? 'bg-slate-800 border-slate-700 text-white'
                : 'bg-transparent border-slate-800 text-slate-400 hover:border-slate-700'
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {aviso && (
        <div role="alert" className="m-4 flex items-center gap-3 px-4 py-3 rounded-lg border border-red-800/40 bg-red-950/50 text-red-400 text-sm">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
          <p>{aviso}</p>
        </div>
      )}

      <div role="tabpanel" aria-label={ABAS.find((a) => a.valor === aba)?.rotulo}>
        {lista.isError ? (
          <div className="p-8 space-y-3">
            <p className="text-sm text-red-400">Não foi possível carregar os comentários.</p>
            <button type="button" onClick={() => void lista.refetch()} className={BOTAO_NEUTRO}>
              Tentar de novo
            </button>
          </div>
        ) : lista.isPending ? (
          <p className="p-8 text-sm text-slate-400">Carregando…</p>
        ) : itens.length === 0 ? (
          <p className="p-8 text-sm text-slate-400">Nenhum comentário aqui.</p>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {itens.map((c) => (
              <CartaoDoComentario key={c.id} comentario={c} aba={aba} onAgir={(acao) => agir(c, acao)} />
            ))}
          </div>
        )}
        {lista.hasNextPage && (
          <div className="p-4 text-center">
            <button type="button" disabled={lista.isFetchingNextPage} onClick={() => void lista.fetchNextPage()} className={BOTAO_NEUTRO}>
              Carregar mais
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ComentariosPage() {
  const { activeTenantId } = useAuthStore();
  const { carregando, erro, pode } = useAcessosDoBlog();

  let corpo;
  if (carregando) {
    corpo = <p className="p-8 text-sm text-slate-400">Carregando…</p>;
  } else if (erro) {
    corpo = <p className="p-8 text-sm text-amber-200">Não foi possível carregar suas permissões nesta empresa.</p>;
  } else if (!pode('blog.comentario.moderar')) {
    corpo = <p className="p-8 text-sm text-slate-300">Você não tem acesso aos comentários deste blog.</p>;
  } else {
    // key: trocar de empresa recomeça a tela, com o "vistos" da empresa nova.
    corpo = <ListaDeComentarios key={activeTenantId} tenantId={activeTenantId} />;
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-8 relative">
      <div className="max-w-7xl mx-auto space-y-6">
        <MenuDoPainel />

        <h1 className="text-2xl font-extrabold tracking-tight text-white flex items-center gap-2.5">
          <MessageSquare className="w-6 h-6 text-accent-400" aria-hidden="true" />
          Comentários
        </h1>

        <div>
          <TenantSwitcher />
          <div className="rounded-b-xl rounded-tr-xl border border-slate-700 bg-slate-900/30 backdrop-blur-md overflow-hidden">
            {corpo}
          </div>
        </div>
      </div>
    </main>
  );
}
