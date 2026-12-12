'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { UpLoader } from '@/components/UpLoader';

export default function RootPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/posts');
  }, [router]);

  return (
    <div className="flex items-center justify-center min-h-screen bg-slate-950">
      <UpLoader tamanho={56} rotulo="Carregando" />
    </div>
  );
}
