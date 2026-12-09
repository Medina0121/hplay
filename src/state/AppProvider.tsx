// Estado global de H!Play: llave, ajustes, historial, Mi Lista y
// catálogo. Equivale al estado de App.jsx del web app, pero con
// SecureStore/AsyncStorage en vez de localStorage.
//
// Perfiles (v1.4.0, Fase 1): historial, Mi Lista y ajustes son POR
// PERFIL (claves hplay_history_<id>, hplay_mylist_<id>,
// hplay_settings_<id>). Al cambiar de perfil se recargan los tres
// de ese perfil; el cambio nunca borra datos. La llave de TMDB y
// el catálogo son globales (no dependen del perfil).

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { HistoryEntry, MyListEntry, Profile, Settings, TitleItem } from '../types';
import { MOVIEMASTER } from '../services/players';
import {
  FALLBACK_TITLES,
  getActionMovies,
  getComedyMovies,
  getDiscoverPage,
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
import {
  historyKeyForProfile,
  loadJson,
  myListKeyForProfile,
  saveJson,
  settingsKeyForProfile,
} from '../services/storage';
import {
  createProfile as createProfileStore,
  deleteProfile as deleteProfileStore,
  ensureProfiles,
  setActiveProfile as persistActiveProfile,
  updateProfile as updateProfileStore,
} from '../services/profiles';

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

export interface CreateProfileInput {
  name: string;
  emoji: string;
  color: string;
  isKid: boolean;
}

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
  // Perfiles (v1.4.0, Fase 1).
  profiles: Profile[];
  activeProfile: Profile | null;
  switchProfile: (id: string) => Promise<void>;
  createProfile: (input: CreateProfileInput) => Promise<Profile>;
  updateProfile: (id: string, patch: Partial<Omit<Profile, 'id'>>) => Promise<void>;
  // Devuelve el error en es-MX, o null si se borró bien.
  deleteProfile: (id: string) => Promise<string | null>;
  // Vuelve a cargar perfiles y datos del perfil activo (tras
  // importar un respaldo, por ejemplo).
  reloadState: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const useApp = (): AppContextValue => {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp fuera de AppProvider');
  }
  return ctx;
};

const DEFAULT_SETTINGS: Settings = {
  service: MOVIEMASTER,
  lang: 'LAT',
  audioPref: 'LAT',
  qualityPref: '720p',
  lowData: false,
};

export const AppProvider = ({ children }: { children: ReactNode }): React.JSX.Element => {
  const [keyReady, setKeyReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [myList, setMyList] = useState<MyListEntry[]>([]);
  const [catalog, setCatalog] = useState<Catalog>(emptyCatalog());
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  // Ref del perfil activo: los callbacks (historial, Mi Lista,
  // ajustes, catálogo) lo leen sin depender del estado, para no
  // quedarse con el perfil anterior tras un cambio.
  const activeProfileIdRef = useRef<string | null>(null);
  // Ref de la lista de perfiles: loadCatalog necesita saber si el
  // perfil activo es de niño sin depender del estado.
  const profilesRef = useRef<Profile[]>([]);
  useEffect(() => {
    profilesRef.current = profiles;
  }, [profiles]);

  // ¿El perfil activo es de niño? En ese caso el catálogo es solo
  // familiar (Fase 3): géneros TMDB 16 animación y 10751 familia.
  const activeIsKid = useCallback((): boolean => {
    const id = activeProfileIdRef.current;
    return profilesRef.current.find((p) => p.id === id)?.isKid ?? false;
  }, []);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null,
    [profiles, activeProfileId],
  );

  // Carga historial, Mi Lista y ajustes de UN perfil.
  const loadProfileData = useCallback(async (profileId: string): Promise<void> => {
    const [storedSettings, savedHistory, savedList] = await Promise.all([
      loadJson<Settings>(settingsKeyForProfile(profileId), DEFAULT_SETTINGS),
      loadHistory(historyKeyForProfile(profileId)),
      loadMyList(myListKeyForProfile(profileId)),
    ]);
    setSettings({ ...DEFAULT_SETTINGS, ...storedSettings });
    setHistory(savedHistory);
    setMyList(savedList);
  }, []);

  // Carga del catálogo. Cada bloque tiene su propio try/catch: si
  // fallan los géneros o las filas temáticas, el catálogo principal
  // ya cargado no se pierde (misma regla que el web).
  //
  // Modo niños (Fase 3): si el perfil activo es de niño, TODAS las
  // filas son familiares (animación 16 y familia 10751) y no hay
  // fila "Porque viste…" (sus recomendaciones podrían no ser
  // familiares). Sin llave, el catálogo de ejemplo queda reducido
  // a Coco.
  const loadCatalog = useCallback(async (): Promise<void> => {
    setCatalogLoading(true);
    setCatalogError(null);
    setNotice('');
    const movies = fallbackMovies();
    const tv = fallbackTv();
    const kidFallback: Catalog = {
      trending: movies.filter((m) => m.id === 354912),
      top10: movies.filter((m) => m.id === 354912),
      popularMovies: movies.filter((m) => m.id === 354912),
      topRated: movies.filter((m) => m.id === 354912),
      nowPlaying: movies.filter((m) => m.id === 354912),
      popularTv: [],
      familyRow: movies.filter((m) => m.id === 354912),
      actionRow: [],
      comedyRow: [],
      becauseRow: null,
    };
    if (activeIsKid()) {
      if (!(await hasKey())) {
        setCatalog(kidFallback);
        setCatalogLoading(false);
        return;
      }
      try {
        const [famMovies, famTv] = await Promise.all([
          getFamilyMovies(),
          getDiscoverPage(
            { with_genres: '16,10751', sort_by: 'popularity.desc' },
            1,
            'tv',
          ),
        ]);
        setCatalog({
          trending: famMovies,
          top10: famMovies.slice(0, 10),
          popularMovies: famMovies,
          topRated: famMovies,
          nowPlaying: famMovies,
          popularTv: famTv.items,
          familyRow: famMovies,
          actionRow: [],
          comedyRow: [],
          becauseRow: null,
        });
      } catch (e: any) {
        setCatalogError(e?.message || 'No se pudo cargar el catálogo');
        setCatalog(kidFallback);
      }
      setCatalogLoading(false);
      return;
    }
    let trend: TitleItem[] = [];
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
      const [trendRes, trendMovies, popular, top, now, tvList] = await Promise.all([
        getTrending(),
        getTrendingMovies(),
        getPopularMovies(),
        getTopRatedMovies(),
        getNowPlaying(),
        getPopularTv(),
      ]);
      trend = trendRes;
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
    // "Porque viste…" (Fase 2, v1.4.0): recomendaciones de los
    // últimos 3 títulos vistos por el PERFIL ACTIVO (no del
    // historial global), sin duplicados y sin títulos ya vistos.
    // Sin historial, usa tendencias; si no hay nada, la fila no
    // se muestra.
    const activeId = activeProfileIdRef.current;
    const saved = activeId ? await loadHistory(historyKeyForProfile(activeId)) : [];
    if (saved.length > 0) {
      const seen = new Set(saved.map((h) => h.type + '-' + h.id));
      const sources: { type: HistoryEntry['type']; id: number; title: string }[] = [];
      const sourceSeen = new Set<string>();
      for (const h of saved) {
        const key = h.type + '-' + h.id;
        if (!sourceSeen.has(key)) {
          sourceSeen.add(key);
          sources.push(h);
        }
        if (sources.length >= 3) {
          break;
        }
      }
      try {
        const lists = await Promise.all(
          sources.map((s) => getRelated(s.type, s.id).catch((): TitleItem[] => [])),
        );
        const merged: TitleItem[] = [];
        const mergedSeen = new Set<string>();
        for (const list of lists) {
          for (const item of list) {
            const key = item.type + '-' + item.id;
            if (!seen.has(key) && !mergedSeen.has(key)) {
              mergedSeen.add(key);
              merged.push(item);
            }
          }
        }
        if (merged.length > 0) {
          const first = sources[0];
          setCatalog((prev) => ({
            ...prev,
            becauseRow: { title: 'Porque viste ' + first.title, items: merged.slice(0, 12) },
          }));
        }
      } catch {
        // Sin recomendaciones: la fila no se muestra.
      }
    } else if (trend.length > 0) {
      setCatalog((prev) => ({
        ...prev,
        becauseRow: { title: 'Porque viste…', items: trend.slice(0, 12) },
      }));
    }
  }, [activeIsKid]);

  useEffect(() => {
    const init = async (): Promise<void> => {
      setKeyReady(await hasKey());
      const { profiles: stored, activeId } = await ensureProfiles();
      setProfiles(stored);
      setActiveProfileId(activeId);
      activeProfileIdRef.current = activeId;
      await loadProfileData(activeId);
      await loadCatalog();
    };
    init();
  }, [loadCatalog, loadProfileData]);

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
    const profileId = activeProfileIdRef.current;
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (profileId) {
        saveJson(settingsKeyForProfile(profileId), next);
      }
      return next;
    });
  }, []);

  const toggleFav = useCallback(async (item: TitleItem): Promise<void> => {
    const profileId = activeProfileIdRef.current;
    const { list } = await toggleMyList(
      item,
      profileId ? myListKeyForProfile(profileId) : undefined,
    );
    setMyList(list);
  }, []);

  const inMyList = useCallback(
    (id: number, type: string): boolean => isInMyList(myList, id, type),
    [myList],
  );

  const recordPlayback = useCallback(async (entry: HistoryEntry): Promise<void> => {
    const profileId = activeProfileIdRef.current;
    const updated = await recordHistory(
      entry,
      profileId ? historyKeyForProfile(profileId) : undefined,
    );
    setHistory(updated);
  }, []);

  const clearHistoryAll = useCallback(async (): Promise<void> => {
    const profileId = activeProfileIdRef.current;
    setHistory(
      await clearHistoryStore(profileId ? historyKeyForProfile(profileId) : undefined),
    );
  }, []);

  // ---- Perfiles (v1.4.0, Fase 1) ----
  const switchProfile = useCallback(
    async (id: string): Promise<void> => {
      if (id === activeProfileIdRef.current) {
        return;
      }
      if (!profiles.some((p) => p.id === id)) {
        return;
      }
      await persistActiveProfile(id);
      activeProfileIdRef.current = id;
      setActiveProfileId(id);
      // Recargar historial, Mi Lista y ajustes de ese perfil. El
      // cambio nunca borra datos de ningún perfil.
      await loadProfileData(id);
      await loadCatalog();
    },
    [profiles, loadProfileData, loadCatalog],
  );

  const createProfile = useCallback(
    async (input: CreateProfileInput): Promise<Profile> => {
      const next = await createProfileStore(input, profiles);
      setProfiles(next);
      return next[next.length - 1];
    },
    [profiles],
  );

  const updateProfile = useCallback(
    async (id: string, patch: Partial<Omit<Profile, 'id'>>): Promise<void> => {
      setProfiles(await updateProfileStore(id, patch, profiles));
    },
    [profiles],
  );

  const deleteProfile = useCallback(
    async (id: string): Promise<string | null> => {
      const { profiles: next, error } = await deleteProfileStore(
        id,
        profiles,
        activeProfileIdRef.current ?? '',
      );
      if (error) {
        return error;
      }
      setProfiles(next);
      return null;
    },
    [profiles],
  );

  const reloadState = useCallback(async (): Promise<void> => {
    const { profiles: stored, activeId } = await ensureProfiles();
    setProfiles(stored);
    setActiveProfileId(activeId);
    activeProfileIdRef.current = activeId;
    await loadProfileData(activeId);
    await loadCatalog();
  }, [loadCatalog, loadProfileData]);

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
      profiles,
      activeProfile,
      switchProfile,
      createProfile,
      updateProfile,
      deleteProfile,
      reloadState,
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
      profiles,
      activeProfile,
      switchProfile,
      createProfile,
      updateProfile,
      deleteProfile,
      reloadState,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};
