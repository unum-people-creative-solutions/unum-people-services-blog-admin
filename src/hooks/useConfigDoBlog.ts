'use client';

import { useQuery } from '@tanstack/react-query';
import { configApi } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';

export const chaveDaConfig = (tenantId: string | null) => ['config', tenantId] as const;

// Configuração do blog da empresa ativa (GET /admin/blog/config). A chave leva a
// empresa: trocar de empresa lê a configuração da nova.
export function useConfigDoBlog() {
  const { isAuthenticated, activeTenantId } = useAuthStore();

  return useQuery({
    queryKey: chaveDaConfig(activeTenantId),
    queryFn: () => configApi.get(),
    enabled: isAuthenticated && !!activeTenantId,
  });
}
