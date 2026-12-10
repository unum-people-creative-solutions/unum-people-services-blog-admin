'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { mensagemDeErro, redesApi } from '@/lib/api';
import { useAcessosDoBlog } from '@/hooks/useAcessosDoBlog';
import { chaveDasRedes, useRedesDoBlog } from '@/hooks/useRedesDoBlog';
import { CHAVE_DO_STATE, gerarState, navegarPara, urlDeAutorizacao } from '@/lib/redes';
import { useAuthStore } from '@/store/useAuthStore';

const CLASSE_DO_BOTAO = 'px-4 py-2 bg-accent-600 hover:bg-accent-500 disabled:opacity-60 rounded-lg transition text-sm font-semibold text-white';
const CLASSE_DO_BOTAO_SECUNDARIO = 'px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition text-sm font-medium text-slate-200';

// Seção "Redes sociais" das configurações: a situação da conexão com o Facebook e o
// Instagram e, para quem gere o blog, conectar e desconectar. Some quando a API diz
// `flag` ou a leitura falha.
export default function SecaoRedes() {
  const queryClient = useQueryClient();
  const activeTenantId = useAuthStore((estado) => estado.activeTenantId);
  const { carregando, pode } = useAcessosDoBlog();
  const redes = useRedesDoBlog();
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const desconectar = useMutation({
    mutationFn: () => redesApi.desconectar(),
    onSuccess: async () => {
      setConfirmando(false);
      setErro(null);
      await queryClient.invalidateQueries({ queryKey: chaveDasRedes(activeTenantId) });
    },
    onError: (err: Error) => {
      setConfirmando(false);
      setErro(mensagemDeErro(err, 'Não foi possível desconectar. Tente de novo.'));
    },
  });

  const situacao = redes.data;
  if (carregando || !situacao || (!situacao.disponivel && situacao.motivo === 'flag')) return null;

  const podeGerir = pode('blog.config.gerir');
  const meta = situacao.meta;
  const caida = meta?.caida === true;
  const conectada = meta?.conectada === true && !caida;

  function conectar() {
    const state = gerarState();
    window.sessionStorage.setItem(CHAVE_DO_STATE, state);
    navegarPara(urlDeAutorizacao({ appId: situacao?.meta_app_id ?? '', origem: window.location.origin, state }));
  }

  let corpo;
  if (!situacao.disponivel) {
    corpo =
      situacao.motivo === 'plano' ? (
        <p className="text-sm text-slate-300">
          Publicar nas redes faz parte dos planos pagos.{' '}
          <a href="https://unumpeople.app/blog#plano" target="_blank" rel="noopener noreferrer" className="font-medium text-accent-400 hover:text-accent-300">
            Conhecer os planos
          </a>
        </p>
      ) : (
        <p className="text-sm text-slate-300">A conexão com as redes ainda não está disponível.</p>
      );
  } else {
    corpo = (
      <>
        {caida && <p className="text-sm text-amber-200">A conexão com o Facebook caiu. Conecte de novo.</p>}
        {conectada && meta && (
          <ul className="space-y-1 text-sm text-slate-300">
            <li>Facebook: {meta.pagina}</li>
            <li>{meta.instagram ? `Instagram: @${meta.instagram}` : 'Instagram: esta Página não tem Instagram profissional ligado.'}</li>
          </ul>
        )}
        {!caida && !conectada && <p className="text-sm text-slate-300">Nenhuma rede conectada.</p>}
        {podeGerir && !conectada && (
          <button type="button" onClick={conectar} className={CLASSE_DO_BOTAO}>
            Conectar Facebook e Instagram
          </button>
        )}
        {podeGerir && conectada && !confirmando && (
          <button type="button" onClick={() => setConfirmando(true)} className={CLASSE_DO_BOTAO_SECUNDARIO}>
            Desconectar
          </button>
        )}
        {podeGerir && conectada && confirmando && (
          <div className="space-y-3">
            <p className="text-sm text-slate-200">Desconectar o Facebook e o Instagram deste blog?</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => desconectar.mutate()} disabled={desconectar.isPending} className={CLASSE_DO_BOTAO}>
                Sim, desconectar
              </button>
              <button type="button" onClick={() => setConfirmando(false)} className={CLASSE_DO_BOTAO_SECUNDARIO}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold text-white">Redes sociais</h2>
      {corpo}
      {erro && (
        <div role="alert" className="flex items-center gap-3 px-4 py-3 rounded-lg border border-red-800/40 bg-red-950/50 text-red-400 text-sm">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
          <p>{erro}</p>
        </div>
      )}
    </section>
  );
}
