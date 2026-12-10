'use client';

import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { presencaApi } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';

// Cada entrada no painel conta como uso do blog: uma chamada por sessão do
// navegador e por empresa. Falha não aparece para ninguém.
function RegistraPresenca() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const activeTenantId = useAuthStore((s) => s.activeTenantId);

  useEffect(() => {
    if (!isAuthenticated || !activeTenantId) return;
    const chave = `presenca:${activeTenantId}`;
    try {
      if (sessionStorage.getItem(chave)) return;
      sessionStorage.setItem(chave, '1');
    } catch {
      // sessionStorage indisponível: sem como lembrar, não registra.
      return;
    }
    presencaApi.registrar().catch(() => {});
  }, [isAuthenticated, activeTenantId]);

  return null;
}

export default function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000,
        retry: false,
      },
    },
  }));

  return (
    <QueryClientProvider client={queryClient}>
      <RegistraPresenca />
      {children}
    </QueryClientProvider>
  );
}
