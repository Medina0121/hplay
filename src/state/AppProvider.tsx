// Estado global de H!Play: llave, ajustes, historial, Mi Lista y
// catálogo. Equivale al estado de App.jsx del web app, pero con
// SecureStore/AsyncStorage en vez de localStorage.

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { HistoryEntry, MyListEntry, Settings, TitleItem } from '../types';
import { MOVIEMASTER } from '../services/players';
import {
  FALLBACK_TITLES,
  getActionMovies,
  getComedyMovies,
  getFamilyMovies,
  getNowPlaying,
  getPopularMovies,
  getPopularTv,
  getRelated,
  getTopRatedMovies,
  getTrending,
  getTrendingMovies,
  hasKey,
  saveKey as saveTmdbKey,
} from '../services/tmdb';
import { clearHistory as clearHistoryStore, loadHistory, recordHistory } from '../services/history';
import { isInMyList, loadMyList, toggleMyList } from '../services/mylist';
import { SETTINGS_STORE_KEY, loadJson, saveJson } from '../services/storage';

export interface BecauseRow {
  title: string;
  items: TitleItem[];
}

export interface Catalog {
  trending: TitleItem[];
  top10: TitleItem[];
  popularMovies: TitleItem[];
  topRated: TitleItem[];
  nowPlaying: TitleItem[];
  popularTv: TitleItem[];
  familyRow: TitleItem[];
  actionRow: TitleItem[];
  comedyRow: TitleItem[];
  becauseRow: BecauseRow | null;
}

const fallbackMovies = (): TitleItem[] =>
  FALLBACK_TITLES.filter((t) => t.type === 'movie');
const fallbackTv = (): TitleItem[] => FALLBACK_TITLES.filter((t) => t.type === 'tv');

const emptyCatalog = (): Catalog => ({
  trending: [],
  top10: [],
  popularMovies: [],
  topRated: [],
  nowPlaying: [],
  popularTv: [],
  familyRow: [],
  actionRow: [],
  comedyRow: [],
  becauseRow: null,
});

interface AppContextValue {
  keyReady: boolean;
  settings: Settings;
  history: HistoryEntry[];
  myList: MyListEntry[];
  catalog: Catalog;
  catalogLoading: boolean;
  catalogError: string | null;
  notice: string;
  setNotice: (msg: string) => void;
  loadCatalog: () => Promise<void>;
  saveKey: (key: string) => Promise<void>;
  deleteKey: () => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  toggleFav: (item: TitleItem) => Promise<void>;
  inMyList: (id: number, type: string) => boolean;
  recordPlayback: (entry: HistoryEntry) => Promise<void>;
  clearHistory: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const useApp = (): AppContextValue => {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp fuera de AppProvider');
  }
  return ctx;
};

const DEFAULT_SETTINGS: Settings = { service: MOVIEMASTER, lang: 'LAT' };

export const AppProvider = ({ children }: { children: ReactNode }): React.JSX.Element => {
  const [keyReady, setKeyReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [myList, setMyList] = useState<MyListEntry[]>([]);
  const [catalog, setCatalog] = useState<Catalog>(emptyCatalog());
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  // Carga del catálogo. Cada bloque tiene su propio try/catch: si
  // fallan los géneros o las filas temáticas, el catálogo principal
  // ya cargado no se pierde (misma regla que el web).
  const loadCatalog = useCallback(async (): Promise<void> => {
    setCatalogLoading(true);
    setCatalogError(null);
    setNotice('');
    const movies = fallbackMovies();
    const tv = fallbackTv();
    if (!(await hasKey())) {
      setCatalog({
        trending: movies,
        top10: movies,
        popularMovies: movies,
        topRated: movies,
        nowPlaying: movies,
        popularTv: tv,
        familyRow: movies.filter((m) => m.id === 354912),
        actionRow: movies.filter((m) => m.id === 603 || m.id === 155),
        comedyRow: [],
        becauseRow: null,
      });
      setCatalogLoading(false);
      return;
    }
    try {
      const [trend, trendMovies, popular, top, now, tvList] = await Promise.all([
        getTrending(),
        getTrendingMovies(),
        getPopularMovies(),
        getTopRatedMovies(),
        getNowPlaying(),
        getPopularTv(),
      ]);
      setCatalog((prev) => ({
        ...prev,
        trending: trend,
        top10: trendMovies.slice(0, 10),
        popularMovies: popular,
        topRated: top,
        nowPlaying: now,
        popularTv: tvList,
      }));
    } catch (e: any) {
      setCatalogError(e?.message || 'No se pudo cargar el catálogo');
      setCatalog({
        trending: movies,
        top10: movies,
        popularMovies: movies,
        topRated: movies,
        nowPlaying: movies,
        popularTv: tv,
        familyRow: movies.filter((m) => m.id === 354912),
        actionRow: movies.filter((m) => m.id === 603 || m.id === 155),
        comedyRow: [],
        becauseRow: null,
      });
      setCatalogLoading(false);
      return;
    }
    // Filas temáticas: se cargan al final, sin bloquear nada.
    try {
      const [fam, act, com] = await Promise.all([
        getFamilyMovies(),
        getActionMovies(),
        getComedyMovies(),
      ]);
      setCatalog((prev) => ({ ...prev, familyRow: fam, actionRow: act, comedyRow: com }));
    } catch {
      // Filas vacías: simplemente no se muestran.
    }
    setCatalogLoading(false);
    // "Porque viste…": recomendaciones del último título visto.
    const saved = await loadHistory();
    if (saved.length > 0) {
      const last = saved[0];
      try {
        const rel = await getRelated(last.type, last.id);
        if (rel.length > 0) {
          setCatalog((prev) => ({
            ...prev,
            becauseRow: { title: 'Porque viste ' + last.title, items: rel },
          }));
        }
      } catch {
        // Sin recomendaciones: la fila no se muestra.
      }
    }
  }, []);

  useEffect(() => {
    const init = async (): Promise<void> => {
      setKeyReady(await hasKey());
      const stored = await loadJson<Settings>(SETTINGS_STORE_KEY, DEFAULT_SETTINGS);
      setSettings({ ...DEFAULT_SETTINGS, ...stored });
      setHistory(await loadHistory());
      setMyList(await loadMyList());
      await loadCatalog();
    };
    init();
  }, [loadCatalog]);

  const saveKey = useCallback(
    async (key: string): Promise<void> => {
      const clean = await saveTmdbKey(key);
      // La llave puede venir de la build (incluida): al borrar la
      // manual, keyReady sigue en true si hay incluida.
      const ready = await hasKey();
      setKeyReady(ready);
      setNotice(
        clean
          ? 'Llave guardada. Cargando catálogo…'
          : ready
            ? 'Llave manual borrada. Se usa la llave incluida en la app.'
            : 'Llave borrada. Se muestra el catálogo de ejemplo.',
      );
      await loadCatalog();
    },
    [loadCatalog],
  );

  const deleteKey = useCallback(async (): Promise<void> => {
    await saveKey('');
  }, [saveKey]);

  const updateSettings = useCallback(async (patch: Partial<Settings>): Promise<void> => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveJson(SETTINGS_STORE_KEY, next);
      return next;
    });
  }, []);

  const toggleFav = useCallback(async (item: TitleItem): Promise<void> => {
    const { list } = await toggleMyList(item);
    setMyList(list);
  }, []);

  const inMyList = useCallback(
    (id: number, type: string): boolean => isInMyList(myList, id, type),
    [myList],
  );

  const recordPlayback = useCallback(async (entry: HistoryEntry): Promise<void> => {
    const updated = await recordHistory(entry);
    setHistory(updated);
  }, []);

  const clearHistoryAll = useCallback(async (): Promise<void> => {
    setHistory(await clearHistoryStore());
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      keyReady,
      settings,
      history,
      myList,
      catalog,
      catalogLoading,
      catalogError,
      notice,
      setNotice,
      loadCatalog,
      saveKey,
      deleteKey,
      updateSettings,
      toggleFav,
      inMyList,
      recordPlayback,
      clearHistory: clearHistoryAll,
    }),
    [
      keyReady,
      settings,
      history,
      myList,
      catalog,
      catalogLoading,
      catalogError,
      notice,
      loadCatalog,
      saveKey,
      deleteKey,
      updateSettings,
      toggleFav,
      inMyList,
      recordPlayback,
      clearHistoryAll,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};
