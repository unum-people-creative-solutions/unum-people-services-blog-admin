'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { watchUntilReady } from '@/lib/sessionImageUrls';

// Prévia de uma imagem recém-enviada. A `public_url` só existe depois que a API processa o arquivo,
// então até o HEAD dela dar 200 a prévia é o próprio arquivo (`blob:`) e depois volta a `null`, para a
// tela mostrar a `public_url`. O hook é dono do `blob:` e da vigia: `definir` de novo, `soltar` ou sair
// da tela liberam os dois, e `definir` depois de a tela sair (um envio que terminou tarde) não cria
// nenhum.
export function usePreviaLocal() {
  const [previa, setPrevia] = useState<string | null>(null);
  const blob = useRef<string | null>(null);
  const cancelarVigia = useRef<(() => void) | null>(null);
  const montado = useRef(true);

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
    (arquivo: File, publicUrl: string) => {
      if (!montado.current) return;
      liberar();
      const local = URL.createObjectURL(arquivo);
      blob.current = local;
      setPrevia(local);
      cancelarVigia.current = watchUntilReady(publicUrl, () => {
        if (blob.current === local) soltar();
      });
    },
    [liberar, soltar],
  );

  return { previa, definir, soltar };
}
