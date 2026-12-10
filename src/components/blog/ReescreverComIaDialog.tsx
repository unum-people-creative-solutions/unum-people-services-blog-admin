'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Loader2, Sparkles } from 'lucide-react';
import { iaApi, type PedidoDeTrecho } from '@/lib/api';
import {
  INSTRUCAO_MAX,
  MSG_IA_FALHOU,
  MSG_TEXTO_MUDOU,
  PEDIDOS_PRONTOS,
  TEMPO_MAXIMO_DA_IA_MS,
  ehTrechoDaIa,
  mensagemDaIa,
} from '@/lib/ia';

interface ReescreverComIaDialogProps {
  // O trecho que estava selecionado quando o autor pediu.
  trecho: string;
  // Troca o trecho no texto pela proposta; false quando o texto mudou e nada foi trocado.
  onUsar: (proposta: string) => boolean;
  onFechar: () => void;
}

type Etapa = 'pedido' | 'escrevendo' | 'proposta';

export function ReescreverComIaDialog({ trecho, onUsar, onFechar }: ReescreverComIaDialogProps) {
  const [livre, setLivre] = useState('');
  const [falha, setFalha] = useState<string | null>(null);
  const [etapa, setEtapa] = useState<Etapa>('pedido');
  const [proposta, setProposta] = useState('');
  const [mudou, setMudou] = useState(false);

  // Janela fechada: a resposta que chegar depois não faz nada (e a chamada é abortada).
  const aberta = useRef(true);
  const emAndamento = useRef(false);
  const abortar = useRef<(() => void) | null>(null);

  useEffect(() => {
    aberta.current = true;
    return () => {
      aberta.current = false;
      abortar.current?.();
    };
  }, []);

  useEffect(() => {
    const aoApertar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFechar();
    };
    document.addEventListener('keydown', aoApertar);
    return () => document.removeEventListener('keydown', aoApertar);
  }, [onFechar]);

  const pedir = async (pedido: PedidoDeTrecho, instrucao: string) => {
    if (emAndamento.current) return;
    emAndamento.current = true;
    setFalha(null);
    setEtapa('escrevendo');

    const controle = new AbortController();
    const prazo = setTimeout(() => controle.abort(), TEMPO_MAXIMO_DA_IA_MS);
    abortar.current = () => controle.abort();
    try {
      const resposta = await iaApi.trecho({ trecho, pedido, instrucao }, controle.signal);
      if (!aberta.current) return;
      if (!ehTrechoDaIa(resposta)) throw new Error(MSG_IA_FALHOU);
      setProposta(resposta.texto);
      setEtapa('proposta');
    } catch (err) {
      if (!aberta.current) return;
      setFalha(mensagemDaIa(err));
      setEtapa('pedido');
    } finally {
      clearTimeout(prazo);
      abortar.current = null;
      emAndamento.current = false;
    }
  };

  const instrucaoLivre = livre.trim();
  const escrevendo = etapa === 'escrevendo';
  const botao = 'px-4 py-2 rounded-lg border border-slate-700 text-sm font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition';

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reescrever-com-ia-titulo"
        className="w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 p-6 space-y-4 shadow-xl"
      >
        <h2 id="reescrever-com-ia-titulo" className="flex items-center gap-2 text-lg font-bold text-white">
          <Sparkles className="w-5 h-5 text-accent-400" aria-hidden="true" />
          Reescrever com IA
        </h2>

        {etapa === 'proposta' ? (
          <div className="space-y-4">
            <div role="group" aria-label="Trecho original" className="space-y-1">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider" aria-hidden="true">Trecho original</p>
              <p className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-950 border border-slate-800 p-3 text-sm text-slate-300">{trecho}</p>
            </div>
            <div role="group" aria-label="Proposta" className="space-y-1">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider" aria-hidden="true">Proposta</p>
              <p className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-950 border border-accent-600/50 p-3 text-sm text-slate-100">{proposta}</p>
            </div>
            {mudou && (
              <p role="alert" className="text-sm text-red-400 flex items-center gap-1">
                <AlertCircle className="w-4 h-4" aria-hidden="true" /> {MSG_TEXTO_MUDOU}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onFechar} className={botao}>
                Descartar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onUsar(proposta)) onFechar();
                  else setMudou(true);
                }}
                className="px-4 py-2 rounded-lg bg-accent-600 hover:bg-accent-500 text-sm font-bold text-white transition"
              >
                Usar
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {PEDIDOS_PRONTOS.map(({ pedido, rotulo }) => (
                <button key={pedido} type="button" disabled={escrevendo} onClick={() => pedir(pedido, '')} className={botao}>
                  {rotulo}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <label htmlFor="ia-outro-pedido" className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Outro pedido
              </label>
              <div className="flex gap-2">
                <input
                  id="ia-outro-pedido"
                  type="text"
                  maxLength={INSTRUCAO_MAX}
                  value={livre}
                  disabled={escrevendo}
                  placeholder="Ex.: deixe mais divertido"
                  onChange={(e) => setLivre(e.target.value)}
                  className="flex-1 px-4 py-2.5 bg-slate-950 border border-slate-800 focus:border-accent-500 focus:ring-1 focus:ring-accent-500 rounded-lg text-sm text-slate-100 placeholder-slate-600 outline-none transition disabled:opacity-60"
                />
                <button
                  type="button"
                  disabled={escrevendo || instrucaoLivre === ''}
                  onClick={() => pedir('livre', instrucaoLivre)}
                  className="px-4 py-2 rounded-lg bg-accent-600 hover:bg-accent-500 disabled:opacity-50 text-sm font-bold text-white transition"
                >
                  Pedir
                </button>
              </div>
            </div>

            {escrevendo && (
              <p role="status" className="flex items-center gap-2 text-sm text-slate-300">
                <Loader2 className="w-4 h-4 animate-spin text-accent-500" aria-hidden="true" />
                A IA está escrevendo…
              </p>
            )}
            {falha && (
              <p role="alert" className="text-sm text-red-400 flex items-center gap-1">
                <AlertCircle className="w-4 h-4" aria-hidden="true" /> {falha}
              </p>
            )}

            <div className="flex justify-end">
              <button type="button" onClick={onFechar} className={botao}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
