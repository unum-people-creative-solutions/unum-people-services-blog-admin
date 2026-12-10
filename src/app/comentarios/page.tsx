'use client';

import { MessageSquare } from 'lucide-react';
import MenuDoPainel from '@/components/MenuDoPainel';
import TenantSwitcher from '@/components/TenantSwitcher';

export default function ComentariosPage() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-8 relative">
      <div className="max-w-7xl mx-auto space-y-6">
        <MenuDoPainel />

        <h1 className="text-2xl font-extrabold tracking-tight text-white flex items-center gap-2.5">
          <MessageSquare className="w-6 h-6 text-accent-400" aria-hidden="true" />
          Comentários
        </h1>

        <TenantSwitcher />
      </div>
    </main>
  );
}
