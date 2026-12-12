import { UpLoader } from '@/components/UpLoader'

/** O que um trecho da tela mostra enquanto carrega: o UpLoader de 32 px acima do texto. */
export function EsperaDeTrecho({ texto = 'Carregando…' }: { texto?: string }) {
  return (
    <div className="p-8 flex flex-col items-center gap-3 text-sm text-slate-400">
      <UpLoader tamanho={32} />
      <p>{texto}</p>
    </div>
  )
}
