'use client';

import { useQuery } from '@tanstack/react-query';
import { redesApi } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';

export const chaveDasRedes = (tenantId: string | null) => ['redes', tenantId] as const;

// Situação das redes da empresa ativa (GET /admin/blog/redes). A chave leva a
// empresa: trocar de empresa lê as redes da nova.
export function useRedesDoBlog() {
  const { isAuthenticated, activeTenantId } = useAuthStore();

  return useQuery({
    queryKey: chaveDasRedes(activeTenantId),
    queryFn: () => redesApi.situacao(),
    enabled: isAuthenticated && !!activeTenantId,
  });
}
