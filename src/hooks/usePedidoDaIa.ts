'use client';

import { useEffect, useRef, useState } from 'react';
import { MSG_IA_FALHOU, TEMPO_MAXIMO_DA_IA_MS, mensagemDaIa } from '@/lib/ia';

// Ciclo de um pedido à IA numa janela (blog-ia-no-post, S1 critério 15 e S2 critério 9):
// uma chamada por vez, aborta no prazo e quando a janela fecha, e a resposta de uma
// janela fechada não chega à janela. `chamar` faz a chamada com o signal; `valida`
// confere a forma da resposta; `aoReceber` leva a resposta válida para a janela.
export function usePedidoDaIa<A extends unknown[], R>(
  chamar: (signal: AbortSignal, ...args: A) => Promise<unknown>,
  valida: (resposta: unknown) => resposta is R,
  aoReceber: (resposta: R) => void,
) {
  const [etapa, setEtapa] = useState<'pedido' | 'escrevendo'>('pedido');
  const [falha, setFalha] = useState<string | null>(null);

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

  const pedir = async (...args: A) => {
    if (emAndamento.current) return;
    emAndamento.current = true;
    setFalha(null);
    setEtapa('escrevendo');

    const controle = new AbortController();
    const prazo = setTimeout(() => controle.abort(), TEMPO_MAXIMO_DA_IA_MS);
    abortar.current = () => controle.abort();
    try {
      const resposta = await chamar(controle.signal, ...args);
      if (!aberta.current) return;
      if (!valida(resposta)) throw new Error(MSG_IA_FALHOU);
      aoReceber(resposta);
      setEtapa('pedido');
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

  return { etapa, falha, pedir };
}
