// Conexão do blog com o Facebook e o Instagram (plano blog-redes).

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
