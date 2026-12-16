export type SearchResultTab = 'Tudo' | 'Contas' | 'Artistas' | 'Músicas' | 'Álbuns';
export type SearchResultCategory = Exclude<SearchResultTab, 'Tudo'>;

export const SEARCH_RESULT_TABS: readonly SearchResultTab[] = [
  'Tudo',
  'Contas',
  'Artistas',
  'Músicas',
  'Álbuns',
];

export function getVisibleSearchCategories(tab: SearchResultTab): Record<SearchResultCategory, boolean> {
  return {
    Contas: tab === 'Tudo' || tab === 'Contas',
    Artistas: tab === 'Tudo' || tab === 'Artistas',
    Músicas: tab === 'Tudo' || tab === 'Músicas',
    Álbuns: tab === 'Tudo' || tab === 'Álbuns',
  };
}
