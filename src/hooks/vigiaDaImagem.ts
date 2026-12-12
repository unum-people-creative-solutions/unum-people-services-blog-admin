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
 * GET do estado a cada 2 s, por até 120 s. Termina com `pronta`/200 da CDN, `recusada`/`erro` ou o
 * prazo; falha de rede ou 5xx na consulta segue no próximo intervalo, sem erro. Devolve o cancelamento:
 * depois dele nada mais é consultado nem entregue.
 */
export function vigiarImagem({ publicUrl, mediaId, aoFicarPronta, aoFalhar }: Vigia): () => void {
  let encerrada = false;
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
          } else {
            agendar();
          }
        },
        () => {
          if (!encerrada) agendar();
        },
      );
    };

    prazo = setTimeout(() => {
      if (encerrada) return;
      encerrar();
      aoFalhar({ tipo: 'demora', mensagem: MENSAGEM_DEMORA });
    }, PRAZO_DO_ESTADO_MS);
    consultar();
  }

  return () => {
    if (!encerrada) encerrar();
  };
}
