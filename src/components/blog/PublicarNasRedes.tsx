'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2, X } from 'lucide-react';
import { mensagemDeErro, redesApi, type RedesDoPost, type ResultadoDePublicarNasRedes, type ResultadoDaRede } from '@/lib/api';
import { AVISO_DA_CAPA, AVISO_DA_LEGENDA, NOME_DA_REDE, gerarState, legendaValida, mensagemDoErroDaRede } from '@/lib/redes';
import { useAuthStore } from '@/store/useAuthStore';
import { UpLoader } from '@/components/UpLoader';

type Rede = 'facebook' | 'instagram';

const CLASSE_DO_BOTAO = 'px-4 py-2 bg-accent-600 hover:bg-accent-500 disabled:opacity-60 rounded-lg transition text-sm font-semibold text-white';
const CLASSE_DO_BOTAO_SECUNDARIO = 'px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition text-sm font-medium text-slate-200';

interface PublicarNasRedesProps {
  postId: string;
  aoFechar: () => void;
}

// Janela "Publicar nas redes": o autor marca as redes, confere a legenda de cada uma e
// vê o resultado. Quem a abre só a desmonta em `aoFechar`: abrir de novo gera outra `chave`.
export default function PublicarNasRedes({ postId, aoFechar }: PublicarNasRedesProps) {
  const activeTenantId = useAuthStore((estado) => estado.activeTenantId);
  const redes = useQuery({
    queryKey: ['redes-do-post', activeTenantId, postId],
    queryFn: () => redesApi.doPost(postId),
    gcTime: 0,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="publicar-nas-redes-titulo"
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 rounded-2xl bg-slate-900 border border-slate-800/80 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <h3 id="publicar-nas-redes-titulo" className="text-lg font-bold text-white">
            Publicar nas redes
          </h3>
          <button type="button" onClick={aoFechar} aria-label="Fechar janela" className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {redes.isPending && (
          <div className="flex items-center gap-2 text-sm text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            Carregando as redes…
          </div>
        )}
        {redes.isError && (
          <>
            <div role="alert" className="px-4 py-3 rounded-lg border border-red-800/40 bg-red-950/50 text-red-400 text-sm">
              {mensagemDeErro(redes.error, 'Não foi possível ler as redes deste post.')}
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={aoFechar} className={CLASSE_DO_BOTAO_SECUNDARIO}>
                Agora não
              </button>
            </div>
          </>
        )}
        {redes.data && <Formulario postId={postId} redes={redes.data} aoFechar={aoFechar} />}
      </div>
    </div>
  );
}

function Formulario({ postId, redes, aoFechar }: { postId: string; redes: RedesDoPost; aoFechar: () => void }) {
  // Gerada ao abrir: reenviar a mesma janela não publica duas vezes.
  const [chave] = useState(gerarState);
  const [marcadas, setMarcadas] = useState<Record<Rede, boolean>>({ facebook: false, instagram: false });
  const [legendas, setLegendas] = useState<Record<Rede, string>>(redes.legendas);
  const [tentou, setTentou] = useState(false);
  const [resultado, setResultado] = useState<ResultadoDePublicarNasRedes | null>(null);

  const publicar = useMutation({
    mutationFn: (pedido: { facebook: { legenda: string } | null; instagram: { legenda: string } | null }) =>
      redesApi.publicar(postId, { chave, ...pedido }),
    onSuccess: (resposta) => setResultado(resposta),
  });

  const conectadas: Rede[] = ['facebook', ...(redes.instagram.conectado ? (['instagram'] as const) : [])];
  const semCapa = !redes.instagram.capa_pronta;
  const desligada = (rede: Rede) => rede === 'instagram' && semCapa;
  const publicadoEm = (rede: Rede) => redes[rede].publicado_em;

  function enviar() {
    setTentou(true);
    const escolhidas = conectadas.filter((rede) => marcadas[rede] && !desligada(rede));
    if (escolhidas.length === 0 || escolhidas.some((rede) => !legendaValida(legendas[rede]))) return;
    publicar.mutate({
      facebook: escolhidas.includes('facebook') ? { legenda: legendas.facebook } : null,
      instagram: escolhidas.includes('instagram') ? { legenda: legendas.instagram } : null,
    });
  }

  if (resultado) {
    return (
      <>
        <ul className="space-y-3">
          {conectadas
            .filter((rede) => resultado[rede])
            .map((rede) => (
              <li key={rede} className="text-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{NOME_DA_REDE[rede]}</p>
                <ResultadoDaRedeNaJanela rede={rede} resultado={resultado[rede]} />
              </li>
            ))}
        </ul>
        <div className="flex justify-end">
          <button type="button" onClick={aoFechar} className={CLASSE_DO_BOTAO}>
            Fechar
          </button>
        </div>
      </>
    );
  }

  const nenhumaMarcada = tentou && !conectadas.some((rede) => marcadas[rede]);

  return (
    <>
      <div className="space-y-4">
        {conectadas.map((rede) => {
          const nome = NOME_DA_REDE[rede];
          const idDoCampo = `legenda-${rede}`;
          const invalida = tentou && marcadas[rede] && !legendaValida(legendas[rede]);
          return (
            <div key={rede} className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                <input
                  type="checkbox"
                  checked={marcadas[rede]}
                  disabled={desligada(rede) || publicar.isPending}
                  onChange={(e) => setMarcadas((atual) => ({ ...atual, [rede]: e.target.checked }))}
                />
                {nome}
              </label>
              {publicadoEm(rede) && (
                <p className="text-xs text-slate-400">Já publicado em {new Date(publicadoEm(rede) as string).toLocaleDateString('pt-BR')}.</p>
              )}
              {desligada(rede) && <p className="text-xs text-amber-200">{AVISO_DA_CAPA}</p>}
              <textarea
                id={idDoCampo}
                aria-label={`Legenda do ${nome}`}
                rows={4}
                value={legendas[rede]}
                disabled={desligada(rede) || publicar.isPending}
                onChange={(e) => setLegendas((atual) => ({ ...atual, [rede]: e.target.value }))}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-accent-500 rounded-lg text-sm text-slate-100 outline-none disabled:opacity-60"
              />
              {invalida && <p className="text-xs text-red-400">{AVISO_DA_LEGENDA}</p>}
            </div>
          );
        })}
      </div>

      {nenhumaMarcada && <p className="text-xs text-slate-400">Marque ao menos uma rede.</p>}
      {publicar.isError && (
        <div role="alert" className="px-4 py-3 rounded-lg border border-red-800/40 bg-red-950/50 text-red-400 text-sm">
          {mensagemDeErro(publicar.error, 'Não foi possível publicar nas redes. Tente de novo.')}
        </div>
      )}

      <div className="flex justify-end gap-3">
        <button type="button" onClick={aoFechar} disabled={publicar.isPending} className={CLASSE_DO_BOTAO_SECUNDARIO}>
          Agora não
        </button>
        <button type="button" onClick={enviar} disabled={publicar.isPending} className={`${CLASSE_DO_BOTAO} inline-flex items-center gap-2`}>
          {publicar.isPending ? (
            <>
              <UpLoader tamanho={18} />
              Publicando…
            </>
          ) : (
            'Publicar nas redes'
          )}
        </button>
      </div>
    </>
  );
}

function ResultadoDaRedeNaJanela({ rede, resultado }: { rede: Rede; resultado: ResultadoDaRede }) {
  if (!resultado) return null;
  if (!resultado.ok) return <p className="text-red-400">{mensagemDoErroDaRede(resultado.erro)}</p>;
  return (
    <p className="text-green-400">
      <span>Publicado no {NOME_DA_REDE[rede]}</span>
      {resultado.url && (
        <>
          {' '}
          <a href={resultado.url} target="_blank" rel="noopener noreferrer" className="font-medium text-accent-400 hover:text-accent-300">
            Ver o post
          </a>
        </>
      )}
    </p>
  );
}
