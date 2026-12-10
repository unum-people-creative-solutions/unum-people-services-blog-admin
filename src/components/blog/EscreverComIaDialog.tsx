'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Loader2, Sparkles } from 'lucide-react';
import { iaApi, type RascunhoDaIa } from '@/lib/api';
import {
  MSG_IA_FALHOU,
  MSG_PALAVRAS_CHAVE,
  MSG_TEMA,
  TEMPO_MAXIMO_DA_IA_MS,
  ehRascunhoDaIa,
  listaDePalavrasChave,
  mensagemDaIa,
  palavrasChaveValidas,
  temaValido,
} from '@/lib/ia';

interface EscreverComIaDialogProps {
  // O formulário já tem título, resumo ou texto: o rascunho só entra depois da confirmação.
  formularioTemConteudo: () => boolean;
  onRascunho: (rascunho: RascunhoDaIa) => void;
  onFechar: () => void;
}

type Etapa = 'pedido' | 'escrevendo' | 'confirmar';

export function EscreverComIaDialog({ formularioTemConteudo, onRascunho, onFechar }: EscreverComIaDialogProps) {
  const [tema, setTema] = useState('');
  const [palavras, setPalavras] = useState('');
  const [erroTema, setErroTema] = useState(false);
  const [erroPalavras, setErroPalavras] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const [etapa, setEtapa] = useState<Etapa>('pedido');
  const [rascunho, setRascunho] = useState<RascunhoDaIa | null>(null);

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

  const escrever = async () => {
    if (emAndamento.current) return;
    const temaOk = temaValido(tema);
    const lista = listaDePalavrasChave(palavras);
    const palavrasOk = palavrasChaveValidas(lista);
    setErroTema(!temaOk);
    setErroPalavras(!palavrasOk);
    if (!temaOk || !palavrasOk) return;

    emAndamento.current = true;
    setFalha(null);
    setEtapa('escrevendo');

    const controle = new AbortController();
    const prazo = setTimeout(() => controle.abort(), TEMPO_MAXIMO_DA_IA_MS);
    abortar.current = () => controle.abort();
    try {
      const resposta = await iaApi.rascunho({ tema: tema.trim(), palavras_chave: lista }, controle.signal);
      if (!aberta.current) return;
      if (!ehRascunhoDaIa(resposta)) throw new Error(MSG_IA_FALHOU);
      if (formularioTemConteudo()) {
        setRascunho(resposta);
        setEtapa('confirmar');
      } else {
        onRascunho(resposta);
        onFechar();
      }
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

  const escrevendo = etapa === 'escrevendo';

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="escrever-com-ia-titulo"
        className="w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 p-6 space-y-4 shadow-xl"
      >
        <h2 id="escrever-com-ia-titulo" className="flex items-center gap-2 text-lg font-bold text-white">
          <Sparkles className="w-5 h-5 text-accent-400" aria-hidden="true" />
          Escrever com IA
        </h2>

        {etapa === 'confirmar' && rascunho ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-300">Substituir o que já está escrito?</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onFechar}
                className="px-4 py-2 rounded-lg border border-slate-700 text-sm font-semibold text-slate-200 hover:bg-slate-800 transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onRascunho(rascunho);
                  onFechar();
                }}
                className="px-4 py-2 rounded-lg bg-accent-600 hover:bg-accent-500 text-sm font-bold text-white transition"
              >
                Substituir
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1">
              <label htmlFor="ia-tema" className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Sobre o que é o post?
              </label>
              <textarea
                id="ia-tema"
                rows={3}
                autoFocus
                value={tema}
                disabled={escrevendo}
                onChange={(e) => setTema(e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 focus:border-accent-500 focus:ring-1 focus:ring-accent-500 rounded-lg text-sm text-slate-100 outline-none transition resize-none disabled:opacity-60"
              />
              {erroTema && (
                <p role="alert" className="text-xs text-red-400 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" /> {MSG_TEMA}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label htmlFor="ia-palavras" className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Palavras-chave
              </label>
              <input
                id="ia-palavras"
                type="text"
                value={palavras}
                disabled={escrevendo}
                placeholder="Separe por vírgula (até 5)"
                onChange={(e) => setPalavras(e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 focus:border-accent-500 focus:ring-1 focus:ring-accent-500 rounded-lg text-sm text-slate-100 placeholder-slate-600 outline-none transition disabled:opacity-60"
              />
              {erroPalavras && (
                <p role="alert" className="text-xs text-red-400 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" /> {MSG_PALAVRAS_CHAVE}
                </p>
              )}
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

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onFechar}
                className="px-4 py-2 rounded-lg border border-slate-700 text-sm font-semibold text-slate-200 hover:bg-slate-800 transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={escrever}
                disabled={escrevendo}
                className="px-4 py-2 rounded-lg bg-accent-600 hover:bg-accent-500 disabled:opacity-50 text-sm font-bold text-white transition"
              >
                Escrever
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
