'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { LogOut, Plus } from 'lucide-react';
import { useAcessosDoBlog } from '@/hooks/useAcessosDoBlog';
import { useConfigDoBlog } from '@/hooks/useConfigDoBlog';
import QuemEstaLogado from '@/components/QuemEstaLogado';
import { useAuthStore } from '@/store/useAuthStore';
import { logoutFromHostedUI } from '@/lib/pkce';

const ITEM = 'px-3 py-2 rounded-lg text-sm font-semibold transition inline-flex items-center gap-2';

function classeDoItem(ativo: boolean) {
  return `${ITEM} ${ativo ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-900'}`;
}

// Menu comum às telas do painel: Posts, Comentários e Configurações (conforme a
// permissão), Novo post, quem está logado e Sair.
export default function MenuDoPainel() {
  const pathname = usePathname() ?? '';
  const { pode } = useAcessosDoBlog();
  // Config ilegível: sem dado, sem número; o resto do menu segue.
  const { data: config } = useConfigDoBlog();

  const podeModerar = pode('blog.comentario.moderar');
  const novos = podeModerar ? (config?.comentarios_novos ?? 0) : 0;
  const em = (rota: string) => pathname === rota || pathname.startsWith(`${rota}/`);

  return (
    <div role="group" aria-label="Menu do painel" className="flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div className="flex flex-col md:flex-row md:items-center gap-4">
        <Image src="/logo.png" alt="Unum People" width={120} height={32} className="object-contain" />
        <nav aria-label="Seções do painel" className="flex items-center gap-1">
          <Link href="/posts" className={classeDoItem(em('/posts'))} aria-current={em('/posts') ? 'page' : undefined}>
            Posts
          </Link>
          {podeModerar && (
            <Link href="/comentarios" className={classeDoItem(em('/comentarios'))} aria-current={em('/comentarios') ? 'page' : undefined}>
              Comentários
              {novos > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-accent-600 text-white text-[10px] font-bold leading-none">
                  {novos}
                </span>
              )}
            </Link>
          )}
          {pode('blog.config.gerir') && (
            <Link href="/configuracoes" className={classeDoItem(em('/configuracoes'))} aria-current={em('/configuracoes') ? 'page' : undefined}>
              Configurações
            </Link>
          )}
        </nav>
      </div>
      <div className="flex items-center gap-3">
        {pode('blog.post.criar') && (
          <Link
            href="/posts/new"
            className="flex items-center gap-2 px-4 py-2 bg-accent-600 hover:bg-accent-500 active:bg-accent-600 rounded-lg transition text-sm font-semibold text-white shadow-md shadow-accent-950/30"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Novo Post
          </Link>
        )}
        <QuemEstaLogado />
        <button
          onClick={() => {
            useAuthStore.getState().logout();
            logoutFromHostedUI();
          }}
          aria-label="Sair"
          title="Sair do sistema"
          className="p-2 rounded-lg border border-slate-800 bg-slate-950/40 hover:bg-slate-900 text-slate-400 hover:text-red-400 hover:border-slate-700/80 transition"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
