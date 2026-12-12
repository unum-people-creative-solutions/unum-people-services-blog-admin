import temas from './temasDoBlog.json';

// Os temas do blog: cópia do catálogo das páginas (plano blog-temas, referencia/temas.json).
// Tema novo no catálogo pede um plano que atualize temasDoBlog.json.
export interface TemaDoBlog {
  id: string;
  label: string;
  familia: string;
  luminosidade: string;
  fundo: string;
  superficie: string;
  texto: string;
  destaque: string;
  texto_do_destaque: string;
}

export const TEMAS_DO_BLOG = temas as TemaDoBlog[];

export const TEMA_PADRAO = 't1';

export interface FamiliaDeTemas {
  familia: string;
  // Nome da família: o do tema claro sem " Claro".
  nome: string;
  temas: TemaDoBlog[];
}

// As famílias na ordem em que aparecem no arquivo.
export const FAMILIAS_DE_TEMAS: FamiliaDeTemas[] = (() => {
  const porFamilia = new Map<string, TemaDoBlog[]>();
  for (const tema of TEMAS_DO_BLOG) porFamilia.set(tema.familia, [...(porFamilia.get(tema.familia) ?? []), tema]);
  return Array.from(porFamilia, ([familia, doGrupo]) => {
    const claro = doGrupo.find((t) => t.luminosidade === 'claro') ?? doGrupo[0];
    return { familia, nome: claro.label.replace(/ Claro$/, ''), temas: doGrupo };
  });
})();

// O tema que abre marcado: o da configuração, ou t1 se faltar ou estiver fora da lista.
export function temaInicial(themeId: string | undefined): string {
  return TEMAS_DO_BLOG.some((t) => t.id === themeId) ? (themeId as string) : TEMA_PADRAO;
}
