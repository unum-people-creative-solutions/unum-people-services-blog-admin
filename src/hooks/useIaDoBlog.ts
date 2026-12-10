'use client';

import { useQuery } from '@tanstack/react-query';
import { iaApi } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';

export type IaDoBlog = 'disponivel' | 'plano' | null;

// Situação da IA do editor (GET /admin/blog/ia). Flag desligada, chamada que
// falha ou ainda sem resposta: null, e o editor não mostra controle de IA.
export function useIaDoBlog(): IaDoBlog {
  const { isAuthenticated, activeTenantId } = useAuthStore();

  const { data } = useQuery({
    queryKey: ['blog-ia', activeTenantId],
    queryFn: () => iaApi.situacao(),
    enabled: isAuthenticated && !!activeTenantId,
  });

  if (data?.disponivel === true) return 'disponivel';
  if (data?.disponivel === false && data.motivo === 'plano') return 'plano';
  return null;
}
