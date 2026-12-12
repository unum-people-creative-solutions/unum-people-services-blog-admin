import { blogApi } from '@/lib/api';
import { MENSAGEM_DEMORA, mensagemDeRecusa } from '@/lib/estadoDaImagem';
import { watchUntilReady } from '@/lib/sessionImageUrls';

export const INTERVALO_DO_ESTADO_MS = 2000;
export const PRAZO_DO_ESTADO_MS = 120_000;

/** Por que a imagem enviada não vai ser usada, com a frase pronta para a área de erro do envio. */
export type FalhaDaImagem =
  | { tipo: 'recusada' | 'erro'; motivo: string | undefined; mensagem: string }
  | { tipo: 'demora'; mensagem: string };

interface Vigia {
  publicUrl: string;
  /** Sem ele (a API ainda não devolve) só a vigia da CDN segue, como antes. */
  mediaId?: string;
  /** A CDN respondeu 200 ou o estado é `pronta`: a prévia local não é mais necessária. */
  aoFicarPronta: () => void;
  aoFalhar: (falha: FalhaDaImagem) => void;
}

/**
 * Vigia da imagem recém-enviada: HEAD na CDN a cada 1 s (watchUntilReady) e, quando há `mediaId`,
 * GET do estado a cada 2 s, por até 120 s. Termina com `pronta`/200 da CDN, `recusada` ou `erro`; falha de
 * rede ou 5xx na consulta segue no próximo intervalo, sem erro. O prazo de 120 s só encerra a consulta do
 * estado e entrega `demora`: a vigia da CDN segue, e o 200 dela (ou um `pronta`/`recusada` que já estava em
 * voo) ainda chega, para a tela tirar o aviso. Devolve o cancelamento: depois dele nada mais é consultado
 * nem entregue.
 */
export function vigiarImagem({ publicUrl, mediaId, aoFicarPronta, aoFalhar }: Vigia): () => void {
  let encerrada = false;
  let prazoVencido = false;
  let proxima: ReturnType<typeof setTimeout> | undefined;
  let prazo: ReturnType<typeof setTimeout> | undefined;

  const encerrar = () => {
    encerrada = true;
    clearTimeout(proxima);
    clearTimeout(prazo);
    cancelarCdn();
  };

  const cancelarCdn = watchUntilReady(publicUrl, () => {
    if (encerrada) return;
    encerrar();
    aoFicarPronta();
  });

  if (mediaId) {
    const agendar = () => {
      proxima = setTimeout(consultar, INTERVALO_DO_ESTADO_MS);
    };

    const consultar = () => {
      if (encerrada) return;
      blogApi.getEstadoDaImagem(mediaId).then(
        ({ status, motivo }) => {
          if (encerrada) return;
          if (status === 'pronta') {
            encerrar();
            aoFicarPronta();
          } else if (status === 'recusada' || status === 'erro') {
            encerrar();
            aoFalhar({ tipo: status, motivo, mensagem: mensagemDeRecusa(motivo) });
          } else if (!prazoVencido) {
            agendar();
          }
        },
        () => {
          if (!encerrada && !prazoVencido) agendar();
        },
      );
    };

    prazo = setTimeout(() => {
      if (encerrada) return;
      prazoVencido = true;
      clearTimeout(proxima);
      aoFalhar({ tipo: 'demora', mensagem: MENSAGEM_DEMORA });
    }, PRAZO_DO_ESTADO_MS);
    consultar();
  }

  return () => {
    if (!encerrada) encerrar();
  };
}
