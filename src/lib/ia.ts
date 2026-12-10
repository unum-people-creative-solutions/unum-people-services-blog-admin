import { ErroDaApi, type RascunhoDaIa } from '@/lib/api';

// Regras da IA do editor (blog-ia-no-post): limites dos campos da janela e a
// mensagem de cada falha. Funções puras, sem tela.

export const TEMA_MIN = 10;
export const TEMA_MAX = 300;
export const PALAVRAS_CHAVE_MAX = 5;
export const TEMPO_MAXIMO_DA_IA_MS = 30_000;

export const MSG_TEMA = 'Descreva o tema com 10 a 300 caracteres.';
export const MSG_PALAVRAS_CHAVE = 'Use até 5 palavras-chave.';
export const MSG_IA_FALHOU = 'A IA não conseguiu escrever agora. Tente de novo.';
export const MSG_IA_FORA_DO_ESCOPO = 'A IA não escreve sobre esse tema. Tente outro.';
export const MSG_IA_TETO = 'O limite de IA do seu plano por hoje acabou. Ele volta amanhã.';
export const MSG_IA_PLANO = 'Escrever com IA faz parte dos planos pagos.';
export const LINK_DOS_PLANOS = 'https://unumpeople.app/blog#plano';

export function temaValido(tema: string): boolean {
  const limpo = tema.trim();
  const tamanho = Array.from(limpo).length;
  return tamanho >= TEMA_MIN && tamanho <= TEMA_MAX && /\p{L}/u.test(limpo);
}

// "a, b,, c," vira ['a', 'b', 'c']: itens sem os espaços das pontas e sem os vazios.
export function listaDePalavrasChave(texto: string): string[] {
  return texto
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p !== '');
}

export function palavrasChaveValidas(lista: string[]): boolean {
  return lista.length <= PALAVRAS_CHAVE_MAX;
}

// A frase de cada falha da IA; o que não é erro conhecido da API (rede, tempo
// esgotado, 400, 404, 500) cai na frase geral.
export function mensagemDaIa(err: unknown): string {
  if (err instanceof ErroDaApi) {
    if (err.status === 422) return MSG_IA_FORA_DO_ESCOPO;
    if (err.status === 429) return MSG_IA_TETO;
    if (err.status === 403 && err.message === 'ia_fora_do_plano') return MSG_IA_PLANO;
  }
  return MSG_IA_FALHOU;
}

export function ehRascunhoDaIa(r: unknown): r is RascunhoDaIa {
  const x = r as Partial<RascunhoDaIa> | null;
  return (
    typeof x?.title === 'string' &&
    typeof x.excerpt === 'string' &&
    typeof x.content_md === 'string' &&
    typeof x.seo?.meta_title === 'string' &&
    typeof x.seo?.meta_description === 'string'
  );
}
