'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Settings } from 'lucide-react';
import { configApi, mensagemDeErro, MENSAGEM_MODO_FORA_DO_PLANO, type ConfigDoBlog, type ModoDeComentarios } from '@/lib/api';
import { useAcessosDoBlog } from '@/hooks/useAcessosDoBlog';
import { chaveDaConfig, useConfigDoBlog } from '@/hooks/useConfigDoBlog';
import EnderecoDoBlog from '@/components/EnderecoDoBlog';
import SecaoAparencia from '@/components/SecaoAparencia';
import SecaoRedes from '@/components/SecaoRedes';
import MenuDoPainel from '@/components/MenuDoPainel';
import TenantSwitcher from '@/components/TenantSwitcher';
import { useAuthStore } from '@/store/useAuthStore';

const MODOS: { valor: ModoDeComentarios; rotulo: string }[] = [
  { valor: 'desligados', rotulo: 'Desligados' },
  { valor: 'publicar', rotulo: 'Publicar na hora' },
  { valor: 'aprovar', rotulo: 'Só depois da aprovação' },
];

const BYTES_POR_MB = 1048576;

// "250,0": megabytes com uma casa e vírgula.
const emMb = (bytes: number) => (bytes / BYTES_POR_MB).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function SecaoComentarios({ config, tenantId }: { config: ConfigDoBlog; tenantId: string | null }) {
  const queryClient = useQueryClient();
  // null: a opção marcada é a gravada.
  const [escolhido, setEscolhido] = useState<ModoDeComentarios | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const gratuito = config.gratuito === true;
  const marcado = escolhido ?? config.comentarios_modo;

  const salvar = useMutation({
    mutationFn: (modo: ModoDeComentarios) => configApi.put(modo),
    onSuccess: (_resposta, modo) => {
      queryClient.setQueryData<ConfigDoBlog>(chaveDaConfig(tenantId), (antes) =>
        antes ? { ...antes, comentarios_modo: modo } : antes,
      );
      setEscolhido(null);
      setErro(null);
      setSalvo(true);
    },
    onError: (err: Error & { status?: number }) => {
      setEscolhido(null);
      setSalvo(false);
      setErro(
        err.status === 403 && err.message === 'modo_fora_do_plano'
          ? MENSAGEM_MODO_FORA_DO_PLANO
          : mensagemDeErro(err, 'Não foi possível salvar as configurações.'),
      );
    },
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        salvar.mutate(marcado);
      }}
    >
      <h2 className="text-lg font-semibold text-white">Comentários</h2>
      <fieldset className="space-y-2">
        <legend className="sr-only">Modo dos comentários</legend>
        {MODOS.map(({ valor, rotulo }) => {
          // Plano gratuito: aprovar antes de publicar fica desligado.
          const foraDoPlano = gratuito && valor === 'aprovar';
          return (
          <label key={valor} className="flex items-center gap-3 text-sm text-slate-200 cursor-pointer">
            <input
              type="radio"
              name="comentarios_modo"
              value={valor}
              checked={marcado === valor && !foraDoPlano}
              disabled={foraDoPlano}
              onChange={() => {
                setEscolhido(valor);
                setSalvo(false);
              }}
              className="accent-emerald-500"
            />
            {rotulo}
          </label>
          );
        })}
        {gratuito && <p className="text-xs text-slate-400">{MENSAGEM_MODO_FORA_DO_PLANO}</p>}
      </fieldset>
      {erro && (
        <div role="alert" className="flex items-center gap-3 px-4 py-3 rounded-lg border border-red-800/40 bg-red-950/50 text-red-400 text-sm">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
          <p>{erro}</p>
        </div>
      )}
      {salvo && (
        <p role="status" className="text-sm text-green-400">
          Configurações salvas.
        </p>
      )}
      <button
        type="submit"
        disabled={salvar.isPending}
        className="px-4 py-2 bg-accent-600 hover:bg-accent-500 disabled:opacity-60 rounded-lg transition text-sm font-semibold text-white"
      >
        Salvar
      </button>
    </form>
  );
}

export default function ConfiguracoesPage() {
  const { activeTenantId } = useAuthStore();
  const { carregando, erro: erroDeAcessos, pode } = useAcessosDoBlog();
  const config = useConfigDoBlog();
  const podeGerir = pode('blog.config.gerir');

  let corpo;
  if (carregando) {
    corpo = <p className="p-8 text-sm text-slate-400">Carregando…</p>;
  } else if (erroDeAcessos) {
    corpo = <p className="p-8 text-sm text-amber-200">Não foi possível carregar suas permissões nesta empresa.</p>;
  } else if (!podeGerir) {
    corpo = <p className="p-8 text-sm text-slate-300">Você não tem acesso às configurações deste blog.</p>;
  } else if (config.isError) {
    corpo = (
      <div className="p-8 space-y-3">
        <p className="text-sm text-red-400">Não foi possível carregar as configurações.</p>
        <button
          onClick={() => void config.refetch()}
          className="px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition text-sm font-medium text-slate-200"
        >
          Tentar de novo
        </button>
      </div>
    );
  } else if (!config.data) {
    corpo = <p className="p-8 text-sm text-slate-400">Carregando…</p>;
  } else {
    // key: trocar de empresa recomeça a seção com o modo da nova.
    corpo = (
      <div className="p-8 space-y-6">
        <EnderecoDoBlog endereco={config.data.endereco} />
        {config.data.gratuito === true && (
          <p className="text-sm text-slate-300">Imagens: {emMb(config.data.imagens_usadas_bytes ?? 0)} MB de 500 MB</p>
        )}
        {config.data.endereco && <SecaoAparencia key={`aparencia-${activeTenantId}`} config={config.data} tenantId={activeTenantId} />}
        <SecaoComentarios key={activeTenantId} config={config.data} tenantId={activeTenantId} />
        <SecaoRedes key={`redes-${activeTenantId}`} />
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-8 relative">
      <div className="max-w-7xl mx-auto space-y-6">
        <MenuDoPainel />

        <h1 className="text-2xl font-extrabold tracking-tight text-white flex items-center gap-2.5">
          <Settings className="w-6 h-6 text-accent-400" aria-hidden="true" />
          Configurações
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
