'use client';

// "Seu blog: {endereco}" como link para o blog gratuito; vazio no blog dentro do site.
export default function EnderecoDoBlog({ endereco }: { endereco?: string }) {
  if (!endereco) return null;
  return (
    <p className="text-sm text-slate-300">
      <a
        href={`https://${endereco}`}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-accent-400 hover:text-accent-300"
      >
        Seu blog: {endereco}
      </a>
    </p>
  );
}
