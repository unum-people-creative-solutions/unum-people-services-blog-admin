'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { EsperaDeTrecho } from '@/components/EsperaDeTrecho';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { redesApi, type PaginaDaMeta } from '@/lib/api';
import { chaveDasRedes } from '@/hooks/useRedesDoBlog';
import { CHAVE_DO_STATE, enderecoDeVolta } from '@/lib/redes';
import { useAuthStore } from '@/store/useAuthStore';

const MSG_FALHA = 'Não foi possível conectar. Tente de novo.';
const MSG_SEM_PAGINAS =
  'Sua conta do Facebook não gerencia nenhuma Página. A publicação nas redes funciona só em Página do Facebook, não no perfil pessoal.';
const ENDERECO_CRIAR_PAGINA = 'https://www.facebook.com/pages/create';

function mensagemDoErro(err: unknown): string {
  const { status, message } = (err ?? {}) as { status?: number; message?: string };
  if (status === 409 && message === 'sem_paginas') return MSG_SEM_PAGINAS;
  if (status === 409 && message === 'escolha_expirada') return 'O tempo para escolher a Página acabou. Conecte de novo.';
  return MSG_FALHA;
}

// Door 1: a volta do diálogo da Meta. O `code` só vale uma vez; o `state` guardado ao
// conectar tem de ser o mesmo que volta na URL.
function VoltaDaMetaConteudo() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const activeTenantId = useAuthStore((estado) => estado.activeTenantId);
  const executou = useRef(false);
  const [estado, setEstado] = useState<'conectando' | 'escolher' | 'erro'>('conectando');
  const [mensagem, setMensagem] = useState('Conectando…');
  const [paginas, setPaginas] = useState<PaginaDaMeta[]>([]);
  const [escolhendo, setEscolhendo] = useState(false);

  function voltarAsConfiguracoes() {
    void queryClient.invalidateQueries({ queryKey: chaveDasRedes(activeTenantId) });
    router.push('/configuracoes');
  }

  useEffect(() => {
    if (executou.current) return;
    executou.current = true;

    const guardado = window.sessionStorage.getItem(CHAVE_DO_STATE);
    // Uso único: o state nunca é reaproveitado numa segunda tentativa.
    window.sessionStorage.removeItem(CHAVE_DO_STATE);

    const falhar = (texto: string) => {
      setEstado('erro');
      setMensagem(texto);
    };

    if (searchParams.get('error')) {
      falhar('Conexão cancelada.');
      return;
    }
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    if (!code || !state || !guardado || state !== guardado) {
      falhar(MSG_FALHA);
      return;
    }

    redesApi
      .conectar(code, enderecoDeVolta(window.location.origin))
      .then((resposta) => {
        if (resposta.conectada) {
          void queryClient.invalidateQueries({ queryKey: chaveDasRedes(activeTenantId) });
          router.push('/configuracoes');
          return;
        }
        setPaginas(resposta.paginas ?? []);
        setEstado('escolher');
      })
      .catch((err) => falhar(mensagemDoErro(err)));
  }, [searchParams, router, queryClient, activeTenantId]);

  async function escolher(pagina: PaginaDaMeta) {
    setEscolhendo(true);
    try {
      await redesApi.escolherPagina(pagina.id);
      voltarAsConfiguracoes();
    } catch (err) {
      setEscolhendo(false);
      setEstado('erro');
      setMensagem(mensagemDoErro(err));
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-950 p-4 text-slate-100">
      <div className="w-full max-w-md bg-slate-900/50 p-8 rounded-2xl border border-slate-800/80 space-y-4">
        {estado === 'conectando' && <h1 className="text-xl font-bold text-white">{mensagem}</h1>}
        {estado === 'erro' && (
          <>
            <h1 className="text-xl font-bold text-white">{mensagem}</h1>
            {mensagem === MSG_SEM_PAGINAS && (
              <a
                href={ENDERECO_CRIAR_PAGINA}
                target="_blank"
                rel="noopener noreferrer"
                className="block text-sm font-medium text-accent-400 hover:text-accent-300"
              >
                Criar uma Página no Facebook
              </a>
            )}
            <Link href="/configuracoes" className="inline-block text-sm font-medium text-accent-400 hover:text-accent-300">
              Voltar às configurações
            </Link>
          </>
        )}
        {estado === 'escolher' && (
          <>
            <h1 className="text-xl font-bold text-white">Escolha a Página</h1>
            <ul className="space-y-2">
              {paginas.map((pagina) => (
                <li key={pagina.id}>
                  <button
                    type="button"
                    disabled={escolhendo}
                    onClick={() => void escolher(pagina)}
                    className="w-full text-left px-4 py-3 bg-slate-800 hover:bg-slate-700 disabled:opacity-60 border border-slate-700 rounded-lg transition text-sm text-slate-200"
                  >
                    {pagina.nome}
                    {pagina.instagram && <span className="ml-2 text-slate-400">@{pagina.instagram}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}

export default function VoltaDaMetaPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-950">
          <EsperaDeTrecho texto="Carregando..." />
        </div>
      }
    >
      <VoltaDaMetaConteudo />
    </Suspense>
  );
}
