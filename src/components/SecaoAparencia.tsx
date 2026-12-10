'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import {
  blogApi,
  configApi,
  mensagemDeErro,
  type AparenciaDoBlog,
  type ConfigDoBlog,
  type ContatoDoBlog,
} from '@/lib/api';
import { chaveDaConfig } from '@/hooks/useConfigDoBlog';
import { CapaEmPreparacao } from '@/components/blog/CapaEmPreparacao';
import { watchUntilReady } from '@/lib/sessionImageUrls';

type Campo = 'titulo' | 'descricao' | 'contato' | 'logo_url';
type TipoDeContato = 'nenhum' | ContatoDoBlog['tipo'];

const OPCOES_DE_CONTATO: { valor: TipoDeContato; rotulo: string }[] = [
  { valor: 'nenhum', rotulo: 'Sem botão' },
  { valor: 'whatsapp', rotulo: 'WhatsApp' },
  { valor: 'link', rotulo: 'Link' },
];

const MSG_TITULO = 'Dê um título de até 60 caracteres.';
const MSG_DESCRICAO = 'Use até 160 caracteres.';
const MSG_CELULAR = 'Informe um celular com DDD.';
const MSG_LINK = 'O link precisa começar com https://.';

// Motivo de cada campo que a API recusa (400 config_invalida com `campo`).
const MOTIVO_DA_API: Record<Campo, string> = {
  titulo: MSG_TITULO,
  descricao: MSG_DESCRICAO,
  contato: 'Confira o contato informado.',
  logo_url: 'Envie o logo de novo.',
};

const CLASSE_DA_PREVIA = 'h-16 max-w-xs object-contain rounded bg-slate-950 p-1';

const tamanho = (texto: string) => Array.from(texto).length;

// Celular brasileiro: DDD (11 a 99) + 9 + 8 dígitos.
const CELULAR = /^[1-9][1-9]9\d{8}$/;

function linkValido(valor: string): boolean {
  if (!valor.startsWith('https://')) return false;
  try {
    return new URL(valor).hostname !== '';
  } catch {
    return false;
  }
}

function contatoInicial(contato: ConfigDoBlog['contato']): { tipo: TipoDeContato; celular: string; link: string } {
  if (contato?.tipo === 'whatsapp') return { tipo: 'whatsapp', celular: contato.valor, link: '' };
  if (contato?.tipo === 'link') return { tipo: 'link', celular: '', link: contato.valor };
  return { tipo: 'nenhum', celular: '', link: '' };
}

export default function SecaoAparencia({ config, tenantId }: { config: ConfigDoBlog; tenantId: string | null }) {
  const queryClient = useQueryClient();
  const inicial = contatoInicial(config.contato);

  const [titulo, setTitulo] = useState(config.titulo ?? '');
  const [descricao, setDescricao] = useState(config.descricao ?? '');
  const [logoUrl, setLogoUrl] = useState(config.logo_url ?? '');
  const [tipo, setTipo] = useState<TipoDeContato>(inicial.tipo);
  const [celular, setCelular] = useState(inicial.celular);
  const [link, setLink] = useState(inicial.link);

  const [avisos, setAvisos] = useState<Partial<Record<Campo, string>>>({});
  const [enviando, setEnviando] = useState(false);
  const [erroDoLogo, setErroDoLogo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);

  // A `public_url` que o envio devolve só existe depois que a API processa a imagem: até o HEAD
  // dar 200 a prévia é o próprio arquivo, como na capa do post (PostForm).
  const [previaLocal, setPreviaLocal] = useState<string | null>(null);
  const previaRef = useRef<string | null>(null);
  const cancelarVigia = useRef<(() => void) | null>(null);
  // O envio termina depois de `await`s: se a seção saiu da tela nesse meio, não há o que mostrar
  // e o cleanup abaixo já rodou, então nem a vigia nem o `blob:` podem nascer.
  const montado = useRef(true);

  function soltarPrevia() {
    cancelarVigia.current?.();
    cancelarVigia.current = null;
    if (previaRef.current) URL.revokeObjectURL(previaRef.current);
    previaRef.current = null;
    setPreviaLocal(null);
  }

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
      cancelarVigia.current?.();
      if (previaRef.current) URL.revokeObjectURL(previaRef.current);
    };
  }, []);

  // Qualquer edição tira a confirmação e o erro do último salvamento.
  const editar = <T,>(definir: (valor: T) => void) => (valor: T) => {
    definir(valor);
    setSalvo(false);
    setErro(null);
  };

  const salvar = useMutation({
    mutationFn: (aparencia: AparenciaDoBlog) => configApi.putAparencia(aparencia),
    onSuccess: (resposta, aparencia) => {
      queryClient.setQueryData<ConfigDoBlog>(chaveDaConfig(tenantId), (antes) =>
        antes ? { ...antes, ...aparencia, ...(resposta ?? {}) } : antes,
      );
      setAvisos({});
      setErro(null);
      setSalvo(true);
    },
    onError: (err: Error & { status?: number; campo?: string }) => {
      setSalvo(false);
      const campo = err.campo as Campo | undefined;
      if (err.status === 400 && campo && campo in MOTIVO_DA_API) {
        setAvisos({ [campo]: MOTIVO_DA_API[campo] });
        setErro(null);
        return;
      }
      setAvisos({});
      setErro(mensagemDeErro(err, 'Não foi possível salvar a aparência.'));
    },
  });

  async function enviarLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo) return;
    setEnviando(true);
    setErroDoLogo(null);
    setSalvo(false);
    try {
      const { url, public_url } = await blogApi.getUploadURL(arquivo.name, arquivo.type, arquivo.size);
      const resposta = await fetch(url, { method: 'PUT', headers: { 'Content-Type': arquivo.type }, body: arquivo });
      if (!montado.current) return;
      if (!resposta.ok) throw new Error('Erro ao enviar imagem ao S3');
      soltarPrevia();
      const local = URL.createObjectURL(arquivo);
      previaRef.current = local;
      setPreviaLocal(local);
      cancelarVigia.current = watchUntilReady(public_url, () => {
        if (previaRef.current === local) soltarPrevia();
      });
      setLogoUrl(public_url);
      setAvisos((antes) => ({ ...antes, logo_url: undefined }));
    } catch (err) {
      setErroDoLogo(mensagemDeErro(err, 'Não foi possível enviar o logo.'));
    } finally {
      setEnviando(false);
    }
  }

  function tentarSalvar() {
    if (salvar.isPending) return;
    const tituloAparado = titulo.trim();
    const descricaoAparada = descricao.trim();
    const novos: Partial<Record<Campo, string>> = {};
    if (tamanho(tituloAparado) < 1 || tamanho(tituloAparado) > 60) novos.titulo = MSG_TITULO;
    if (tamanho(descricaoAparada) > 160) novos.descricao = MSG_DESCRICAO;

    let contato: ContatoDoBlog | null = null;
    if (tipo === 'whatsapp') {
      const digitos = celular.replace(/\D/g, '');
      if (CELULAR.test(digitos)) contato = { tipo: 'whatsapp', valor: digitos };
      else novos.contato = MSG_CELULAR;
    } else if (tipo === 'link') {
      const endereco = link.trim();
      if (linkValido(endereco)) contato = { tipo: 'link', valor: endereco };
      else novos.contato = MSG_LINK;
    }

    setAvisos(novos);
    setErro(null);
    setSalvo(false);
    if (Object.keys(novos).length > 0) return;
    salvar.mutate({ titulo: tituloAparado, descricao: descricaoAparada, logo_url: logoUrl, contato });
  }

  const aviso = (campo: Campo) =>
    avisos[campo] ? (
      <p id={`aparencia-${campo}-aviso`} className="text-sm text-red-400">
        {avisos[campo]}
      </p>
    ) : null;
  const descrito = (campo: Campo) => (avisos[campo] ? `aparencia-${campo}-aviso` : undefined);

  const entrada =
    'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent-500';

  return (
    <form
      aria-labelledby="aparencia-titulo"
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        tentarSalvar();
      }}
    >
      <h2 id="aparencia-titulo" className="text-lg font-semibold text-white">
        Aparência
      </h2>

      <div className="space-y-1">
        <p className="text-sm font-medium text-slate-200">Endereço do blog</p>
        <p className="text-sm text-slate-300">{config.endereco}</p>
        <p className="text-xs text-slate-400">O endereço não pode ser mudado.</p>
      </div>

      <div className="space-y-1">
        <label htmlFor="aparencia-titulo-campo" className="block text-sm font-medium text-slate-200">
          Título do blog
        </label>
        <input
          id="aparencia-titulo-campo"
          type="text"
          value={titulo}
          onChange={(e) => editar(setTitulo)(e.target.value)}
          aria-invalid={!!avisos.titulo}
          aria-describedby={descrito('titulo')}
          className={entrada}
        />
        {aviso('titulo')}
      </div>

      <div className="space-y-1">
        <label htmlFor="aparencia-descricao-campo" className="block text-sm font-medium text-slate-200">
          Descrição
        </label>
        <textarea
          id="aparencia-descricao-campo"
          rows={3}
          value={descricao}
          onChange={(e) => editar(setDescricao)(e.target.value)}
          aria-invalid={!!avisos.descricao}
          aria-describedby={descrito('descricao')}
          className={entrada}
        />
        {aviso('descricao')}
      </div>

      <div role="group" aria-labelledby="aparencia-logo-rotulo" className="space-y-2">
        <p id="aparencia-logo-rotulo" className="text-sm font-medium text-slate-200">
          Logo
        </p>
        {logoUrl &&
          (previaLocal ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previaLocal} alt="Prévia do logo" className={CLASSE_DA_PREVIA} />
          ) : (
            <CapaEmPreparacao src={logoUrl} alt="Prévia do logo" className={CLASSE_DA_PREVIA} />
          ))}
        <div className="flex flex-wrap items-center gap-3">
          <label className="cursor-pointer px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition text-sm font-medium text-slate-200">
            {enviando ? 'Enviando…' : 'Escolher logo'}
            <input type="file" accept="image/*" onChange={enviarLogo} disabled={enviando} className="sr-only" />
          </label>
          {logoUrl && (
            <button
              type="button"
              onClick={() => {
                soltarPrevia();
                setLogoUrl('');
                setSalvo(false);
              }}
              className="text-sm text-slate-300 hover:text-white underline"
            >
              Remover logo
            </button>
          )}
        </div>
        {erroDoLogo && <p className="text-sm text-red-400">{erroDoLogo}</p>}
        {aviso('logo_url')}
      </div>

      <fieldset aria-describedby={descrito('contato')} className="space-y-2">
        <legend className="text-sm font-medium text-slate-200">Botão de contato</legend>
        <div className="space-y-2">
          {OPCOES_DE_CONTATO.map(({ valor, rotulo }) => (
            <label key={valor} className="flex items-center gap-3 text-sm text-slate-200 cursor-pointer">
              <input
                type="radio"
                name="contato_tipo"
                value={valor}
                checked={tipo === valor}
                onChange={() => editar(setTipo)(valor)}
                className="accent-emerald-500"
              />
              {rotulo}
            </label>
          ))}
        </div>
        {tipo === 'whatsapp' && (
          <div className="space-y-1">
            <label htmlFor="aparencia-celular" className="block text-sm text-slate-200">
              Celular
            </label>
            <input
              id="aparencia-celular"
              type="tel"
              inputMode="tel"
              value={celular}
              onChange={(e) => editar(setCelular)(e.target.value)}
              aria-invalid={!!avisos.contato}
              aria-describedby={descrito('contato')}
              className={entrada}
            />
          </div>
        )}
        {tipo === 'link' && (
          <div className="space-y-1">
            <label htmlFor="aparencia-link" className="block text-sm text-slate-200">
              Endereço do link
            </label>
            <input
              id="aparencia-link"
              type="url"
              value={link}
              onChange={(e) => editar(setLink)(e.target.value)}
              aria-invalid={!!avisos.contato}
              aria-describedby={descrito('contato')}
              className={entrada}
            />
          </div>
        )}
        {aviso('contato')}
      </fieldset>

      {erro && (
        <div role="alert" className="flex items-center gap-3 px-4 py-3 rounded-lg border border-red-800/40 bg-red-950/50 text-red-400 text-sm">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
          <p>{erro}</p>
        </div>
      )}
      {salvo && (
        <p role="status" className="text-sm text-green-400">
          Aparência salva. O blog mostra a mudança em até 2 minutos.
        </p>
      )}
      <button
        type="submit"
        disabled={salvar.isPending || enviando}
        className="px-4 py-2 bg-accent-600 hover:bg-accent-500 disabled:opacity-60 rounded-lg transition text-sm font-semibold text-white"
      >
        Salvar aparência
      </button>
    </form>
  );
}
