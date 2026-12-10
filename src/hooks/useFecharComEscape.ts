'use client';

import { useEffect } from 'react';

// Apertar Escape chama `aoFechar`; o efeito é refeito quando `aoFechar` muda.
export function useFecharComEscape(aoFechar: () => void) {
  useEffect(() => {
    const aoApertar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') aoFechar();
    };
    document.addEventListener('keydown', aoApertar);
    return () => document.removeEventListener('keydown', aoApertar);
  }, [aoFechar]);
}
