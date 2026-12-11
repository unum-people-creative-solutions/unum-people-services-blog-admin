// Conexão do blog com o Facebook e o Instagram e publicação do post nelas (plano blog-redes).

import { redesApi, type SituacaoDasRedes } from '@/lib/api';

// Door 1: a volta do diálogo da Meta. É o mesmo endereço que a API aceita em
// `redirect_uri` e que o dono cadastra no app da Meta (não é o /auth/callback do login).
export const CAMINHO_DA_VOLTA = '/configuracoes/redes/callback';

// O `state` fica na sessão até a volta, que o confere e apaga.
export const CHAVE_DO_STATE = 'redes_meta_state';

const DIALOGO_DA_META = 'https://www.facebook.com/v27.0/dialog/oauth';

const ESCOPOS_DA_META = 'pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish';

export const enderecoDeVolta = (origem: string) => `${origem}${CAMINHO_DA_VOLTA}`;

export function urlDeAutorizacao(params: { appId: string; origem: string; state: string }): string {
  const query = new URLSearchParams({
    client_id: params.appId,
    redirect_uri: enderecoDeVolta(params.origem),
    state: params.state,
    scope: ESCOPOS_DA_META,
  });
  return `${DIALOGO_DA_META}?${query.toString()}`;
}

// 32 bytes aleatórios em hexadecimal: 64 caracteres.
export function gerarState(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// À parte para o teste trocar: o jsdom não navega.
export function navegarPara(url: string): void {
  window.location.assign(url);
}

export const NOME_DA_REDE = { facebook: 'Facebook', instagram: 'Instagram' } as const;

export const LEGENDA_MAXIMA = 2000;

export const AVISO_DA_LEGENDA = 'Escreva uma legenda de até 2.000 caracteres.';
export const AVISO_DA_CAPA = 'O Instagram precisa de uma imagem de capa. Envie a capa de novo.';

// A legenda de uma rede marcada: de 1 a 2.000 caracteres, contados como a API conta: pelos
// caracteres (um emoji é 1, não 2 como em `.length`) e sem os espaços e quebras de linha das pontas.
export function legendaValida(legenda: string): boolean {
  const quantidade = Array.from(legenda.trim()).length;
  return quantidade >= 1 && quantidade <= LEGENDA_MAXIMA;
}

// Há onde publicar: a seção está disponível e a conexão existe e não caiu.
export function haRedeParaPublicar(situacao: SituacaoDasRedes | undefined): boolean {
  return situacao?.disponivel === true && situacao.meta?.conectada === true && situacao.meta.caida !== true;
}

// Lê as redes na hora de publicar o post. Falhou a leitura: publica como sempre, sem janela.
export async function lerSeHaRedeParaPublicar(): Promise<boolean> {
  try {
    return haRedeParaPublicar(await redesApi.situacao());
  } catch {
    return false;
  }
}

// O que a janela diz de um `erro` que a API devolve para uma rede.
export function mensagemDoErroDaRede(erro: string): string {
  switch (erro) {
    case 'instagram_processando':
      return 'O Instagram ainda está processando. Confira o perfil em alguns minutos.';
    case 'conexao_caida':
      return 'A conexão com o Facebook caiu. Conecte de novo nas configurações.';
    case 'capa_sem_jpeg':
      return AVISO_DA_CAPA;
    case 'facebook_sem_confirmacao':
      return 'O Facebook não confirmou a publicação a tempo. Confira a Página antes de publicar de novo, para não duplicar o post.';
    case 'meta_sem_resposta':
      return 'A rede não respondeu a tempo. Confira a Página e o perfil antes de publicar de novo, para não duplicar o post.';
    case 'falha_na_meta':
      return 'A rede não aceitou a publicação. Tente de novo em alguns minutos.';
    case 'post_sem_endereco':
      return 'O blog ainda não está no ar, então o post não tem endereço para o link.';
    case 'instagram_error':
    case 'instagram_expired':
      return 'O Instagram não aceitou a imagem da capa. Troque a capa e tente de novo.';
    default:
      return `A rede recusou: ${erro}`;
  }
}
