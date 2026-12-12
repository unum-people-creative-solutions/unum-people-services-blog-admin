'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { registerRefusedImageUrl } from '@/lib/sessionImageUrls';
import { vigiarImagem, type FalhaDaImagem } from '@/hooks/vigiaDaImagem';

// Prévia de uma imagem recém-enviada. A `public_url` só existe depois que a API processa o arquivo,
// então até a vigia (vigiarImagem) saber que ela está pronta a prévia é o próprio arquivo (`blob:`) e
// depois volta a `null`, para a tela mostrar a `public_url`. Se a API recusa a imagem, a vigia também
// solta a prévia e entrega a falha em `aoFalhar`, para a tela limpar o campo e mostrar o motivo; no
// prazo de 120 s em processamento só entrega o aviso e a prévia fica. O hook é dono do `blob:` e da
// vigia: `definir` de novo, `soltar` ou sair da tela liberam os dois, e `definir` depois de a tela sair
// (um envio que terminou tarde) não cria nenhum.
export function usePreviaLocal({ aoFalhar }: { aoFalhar?: (falha: FalhaDaImagem) => void } = {}) {
  const [previa, setPrevia] = useState<string | null>(null);
  const blob = useRef<string | null>(null);
  const cancelarVigia = useRef<(() => void) | null>(null);
  const montado = useRef(true);
  const aoFalharAtual = useRef(aoFalhar);

  useEffect(() => {
    aoFalharAtual.current = aoFalhar;
  });

  const liberar = useCallback(() => {
    cancelarVigia.current?.();
    cancelarVigia.current = null;
    if (blob.current) URL.revokeObjectURL(blob.current);
    blob.current = null;
  }, []);

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
      liberar();
    };
  }, [liberar]);

  const soltar = useCallback(() => {
    liberar();
    setPrevia(null);
  }, [liberar]);

  const definir = useCallback(
    (arquivo: File, publicUrl: string, mediaId?: string) => {
      if (!montado.current) return;
      liberar();
      const local = URL.createObjectURL(arquivo);
      blob.current = local;
      setPrevia(local);
      cancelarVigia.current = vigiarImagem({
        publicUrl,
        mediaId,
        aoFicarPronta: () => {
          if (blob.current === local) soltar();
        },
        aoFalhar: (falha) => {
          if (blob.current !== local) return;
          if (falha.tipo !== 'demora') registerRefusedImageUrl(publicUrl);
          if (falha.tipo !== 'demora') soltar();
          aoFalharAtual.current?.(falha);
        },
      });
    },
    [liberar, soltar],
  );

  return { previa, definir, soltar };
}
