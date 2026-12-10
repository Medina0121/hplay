// Pantalla de búsqueda: texto, descubrimiento con filtros y
// búsqueda por persona.
// REGLA ANTI-TRABA (la misma del web v4.1): escribir NUNCA navega.
// El texto vive solo en el estado local; la búsqueda corre con
// debounce de 300 ms y AbortController, y al dar Enter se busca
// igual. La entrada nunca se resetea desde la navegación, así el
// teclado no se cierra ni se comen las letras mientras escribes.
// Descubrimiento (Fase 2, v1.4.0): cuando no hay texto, se muestran
// los filtros (tipo, año, rating, género, orden) sobre discover de
// TMDB, con "Ver más" paginado y "Me siento con suerte".

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { Genre, PersonResult, TitleItem, TitleType } from '../types';
import { colors, gradientColors, screenPad, spacing } from '../theme';
import { TitleGrid } from '../components/TitleGrid';
import { Skeleton } from '../components/MovieCard';
import { ErrorBox } from '../components/ErrorBox';
import { TvPressable } from '../components/TvFocus';
import { useApp } from '../state/AppProvider';
import {
  FALLBACK_TITLES,
  getDiscoverPage,
  getMovieGenres,
  getTvGenres,
  hasKey,
  normalizeItem,
  posterUrl,
  searchPerson,
  searchTmdb,
} from '../services/tmdb';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type SearchStatus = 'idle' | 'loading' | 'ok' | 'error';
type SearchMode = 'title' | 'person';
type SortKey = 'popular' | 'top' | 'recent';

const CURRENT_YEAR = new Date().getFullYear();
const YEARS: string[] = Array.from({ length: 15 }, (_, i) => String(CURRENT_YEAR - i));
const RATINGS = [0, 6, 7, 8];
const SORTS: { key: SortKey; label: string }[] = [
  { key: 'popular', label: 'Popularidad' },
  { key: 'top', label: 'Mejor valoradas' },
  { key: 'recent', label: 'Más recientes' },
];

const Chip = ({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}): React.JSX.Element => (
  <Pressable
    style={[styles.chip, active && styles.chipActive]}
    onPress={onPress}
    accessibilityState={{ selected: active }}>
    {active ? (
      // Chip activo con degradado y texto blanco (Neón cine).
      <LinearGradient
        colors={gradientColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.chipGradient}>
        <Text style={[styles.chipLabel, styles.chipLabelActive]}>{label}</Text>
      </LinearGradient>
    ) : (
      <Text style={styles.chipLabel}>{label}</Text>
    )}
  </Pressable>
);

// Esqueletos de carga (quick win 7): cuadrícula de tarjetas con
// pulso, en vez de "Buscando…" / "Descubriendo…".
const GridSkeleton = (): React.JSX.Element => (
  <View style={styles.skeletonGrid}>
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <View key={i} style={styles.skeletonCard}>
        <Skeleton width="100%" height={165} radius={10} />
        <Skeleton width="80%" height={12} />
      </View>
    ))}
  </View>
);

const PeopleSkeleton = (): React.JSX.Element => (
  <View style={styles.skeletonPeople}>
    {[0, 1].map((i) => (
      <View key={i} style={styles.skeletonPersonRow}>
        <Skeleton width={56} height={84} radius={8} />
        <View style={styles.skeletonPersonText}>
          <Skeleton width={140} height={16} />
          <Skeleton width={100} height={12} />
        </View>
      </View>
    ))}
  </View>
);

export const SearchScreen = (): React.JSX.Element => {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  // Modo niños (Fase 3): el descubrimiento es solo familiar.
  const { activeProfile } = useApp();
  const isKid = activeProfile?.isKid ?? false;
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<SearchStatus>('idle');
  const [items, setItems] = useState<TitleItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSearchRef = useRef('');

  // ---- Descubrimiento y persona (Fase 2) ----
  const [mode, setMode] = useState<SearchMode>('title');
  const [discoverType, setDiscoverType] = useState<TitleType>('movie');
  const [year, setYear] = useState('Todos');
  const [minRating, setMinRating] = useState(0);
  const [genreId, setGenreId] = useState(0);
  const [sortKey, setSortKey] = useState<SortKey>('popular');
  const [genres, setGenres] = useState<Genre[]>([]);
  const [discoverItems, setDiscoverItems] = useState<TitleItem[]>([]);
  const [discoverStatus, setDiscoverStatus] = useState<SearchStatus>('idle');
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [discoverPage, setDiscoverPage] = useState(1);
  const [discoverTotalPages, setDiscoverTotalPages] = useState(1);
  const [discoverLoadingMore, setDiscoverLoadingMore] = useState(false);
  const [luckyLoading, setLuckyLoading] = useState(false);
  const [luckyError, setLuckyError] = useState<string | null>(null);
  const [people, setPeople] = useState<PersonResult[]>([]);
  const [peopleStatus, setPeopleStatus] = useState<SearchStatus>('idle');
  const [peopleError, setPeopleError] = useState<string | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<PersonResult | null>(null);

  const runSearch = useCallback(async (text: string): Promise<void> => {
    const clean = (text || '').trim();
    if (!clean) {
      setStatus('idle');
      setItems([]);
      setError(null);
      lastSearchRef.current = '';
      return;
    }
    if (lastSearchRef.current === clean && status === 'ok') {
      return;
    }
    lastSearchRef.current = clean;
    if (abortRef.current) {
      abortRef.current.abort();
    }
    if (!(await hasKey())) {
      const hits = FALLBACK_TITLES.filter((t) =>
        t.title.toLowerCase().includes(clean.toLowerCase()),
      ).map((t) => normalizeItem(t, t.type));
      setItems(hits);
      setStatus('ok');
      setError(null);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus('loading');
    try {
      const hits = await searchTmdb(clean, { signal: controller.signal });
      setItems(hits);
      setStatus('ok');
      setError(null);
    } catch (e: any) {
      if (e && e.name === 'AbortError') {
        return;
      }
      setStatus('error');
      setItems([]);
      setError(e?.message || 'La búsqueda falló.');
      setErrorKind(e?.isAuth ? 'auth' : e?.isNetwork ? 'network' : 'other');
    }
  }, [status]);

  const runPersonSearch = useCallback(async (text: string): Promise<void> => {
    const clean = (text || '').trim();
    if (!clean) {
      setPeopleStatus('idle');
      setPeople([]);
      setPeopleError(null);
      return;
    }
    if (!(await hasKey())) {
      setPeople([]);
      setPeopleStatus('error');
      setPeopleError('Necesitas una llave de TMDB para buscar personas.');
      return;
    }
    setPeopleStatus('loading');
    try {
      const hits = await searchPerson(clean);
      setPeople(hits);
      setPeopleStatus('ok');
      setPeopleError(null);
    } catch (e: any) {
      if (e && e.name === 'AbortError') {
        return;
      }
      setPeople([]);
      setPeopleStatus('error');
      setPeopleError(e?.message || 'La búsqueda de personas falló.');
    }
  }, []);

  // Al borrar el texto, el reseteo es inmediato y va en el
  // manejador (evento), no en un efecto: el lint prohíbe setState
  // síncrono dentro de efectos.
  const updateQuery = useCallback((text: string): void => {
    setQuery(text);
    if (!text.trim()) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setStatus('idle');
      setItems([]);
      setError(null);
      setPeople([]);
      setPeopleStatus('idle');
      setPeopleError(null);
      setSelectedPerson(null);
    }
  }, []);

  // Escribir busca solo, con 300 ms de espera para no pedirle a
  // TMDB por cada letra. No hay navegación aquí: nada de cambiar
  // de pantalla ni de reseteo del texto mientras escribes.
  useEffect(() => {
    const text = query.trim();
    if (!text) {
      return undefined;
    }
    timerRef.current = setTimeout(
      () => (mode === 'person' ? runPersonSearch(text) : runSearch(text)),
      300,
    );
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [query, runSearch, runPersonSearch, mode]);

  useEffect(
    () => (): void => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    },
    [],
  );

  // ---- Descubrimiento (Fase 2) ----
  const discoverParams = useCallback((): Record<string, string> => {
    const params: Record<string, string> = {
      sort_by:
        sortKey === 'popular'
          ? 'popularity.desc'
          : sortKey === 'top'
            ? 'vote_average.desc'
            : discoverType === 'tv'
              ? 'first_air_date.desc'
              : 'release_date.desc',
    };
    // Modo niños (Fase 3): el descubrimiento añade el filtro
    // familiar (animación 16 y familia 10751) y manda sobre el
    // género elegido: en el perfil de niño solo hay títulos
    // familiares.
    if (isKid) {
      params.with_genres = '16,10751';
    } else if (genreId > 0) {
      params.with_genres = String(genreId);
    }
    if (minRating > 0) {
      params['vote_average.gte'] = String(minRating);
    }
    if (year !== 'Todos') {
      params[discoverType === 'tv' ? 'first_air_date_year' : 'primary_release_year'] = year;
    }
    if (sortKey === 'top') {
      // Sin votos mínimos, "mejor valoradas" lo ganan títulos con
      // un solo voto de 10: TMDB documenta vote_count.gte en discover.
      params['vote_count.gte'] = '300';
    }
    return params;
  }, [discoverType, year, minRating, genreId, sortKey, isKid]);

  const loadDiscover = useCallback(
    async (page: number, append: boolean): Promise<void> => {
      if (append) {
        setDiscoverLoadingMore(true);
      } else {
        setDiscoverStatus('loading');
      }
      setDiscoverError(null);
      try {
        if (!(await hasKey())) {
          setDiscoverItems([]);
          setDiscoverStatus('error');
          setDiscoverError('Necesitas una llave de TMDB para descubrir títulos.');
          return;
        }
        const res = await getDiscoverPage(discoverParams(), page, discoverType);
        if (append) {
          setDiscoverItems((prev) => [...prev, ...res.items]);
        } else {
          setDiscoverItems(res.items);
        }
        setDiscoverPage(res.page);
        setDiscoverTotalPages(res.totalPages);
        setDiscoverStatus('ok');
      } catch (e: any) {
        if (!append) {
          setDiscoverItems([]);
          setDiscoverStatus('error');
          setDiscoverError(e?.message || 'No se pudo cargar el descubrimiento.');
        }
      } finally {
        setDiscoverLoadingMore(false);
      }
    },
    [discoverParams, discoverType],
  );

  // Géneros según el tipo elegido (película o serie).
  useEffect(() => {
    let cancelled = false;
    (async (): Promise<void> => {
      try {
        const list =
          discoverType === 'tv' ? await getTvGenres() : await getMovieGenres();
        if (!cancelled) {
          setGenres(list);
        }
      } catch {
        if (!cancelled) {
          setGenres([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [discoverType]);

  // Sin texto, el descubrimiento es el contenido de la pantalla:
  // se recarga al cambiar cualquier filtro.
  useEffect(() => {
    if (mode !== 'title' || query.trim()) {
      return undefined;
    }
    const load = async (): Promise<void> => {
      await loadDiscover(1, false);
    };
    load();
    return undefined;
  }, [mode, query, loadDiscover]);

  const loadMoreDiscover = useCallback((): void => {
    if (discoverLoadingMore || discoverPage >= discoverTotalPages) {
      return;
    }
    loadDiscover(discoverPage + 1, true);
  }, [discoverLoadingMore, discoverPage, discoverTotalPages, loadDiscover]);

  const luckyPick = useCallback(async (): Promise<void> => {
    setLuckyLoading(true);
    setLuckyError(null);
    try {
      if (!(await hasKey())) {
        setLuckyError('Necesitas una llave de TMDB para usarlo.');
        return;
      }
      const page = 1 + Math.floor(Math.random() * 5);
      const res = await getDiscoverPage(discoverParams(), page, discoverType);
      if (res.items.length === 0) {
        setLuckyError('No salió nada con esos filtros. Prueba con otros.');
        return;
      }
      const pick = res.items[Math.floor(Math.random() * res.items.length)];
      navigation.navigate('Detail', { type: pick.type, id: pick.id, title: pick.title });
    } catch (e: any) {
      setLuckyError(e?.message || 'No se pudo elegir un título.');
    } finally {
      setLuckyLoading(false);
    }
  }, [discoverParams, discoverType, navigation]);

  const switchMode = useCallback((next: SearchMode): void => {
    setMode(next);
    setSelectedPerson(null);
    setPeople([]);
    setPeopleStatus('idle');
    setPeopleError(null);
    setItems([]);
    setStatus('idle');
    setError(null);
    lastSearchRef.current = '';
  }, []);

  const goToDetail = useCallback(
    (item: TitleItem): void => {
      navigation.navigate('Detail', { type: item.type, id: item.id, title: item.title });
    },
    [navigation],
  );

  const showingTextResults = mode === 'title' && query.trim() !== '';
  const heading = showingTextResults
    ? 'Resultados para “' + query.trim() + '”'
    : mode === 'person'
      ? 'Buscar persona'
      : 'Descubrir';

  // El buscador respeta el área segura: antes quedaba pegado al
  // techo (notch/status bar) porque el contenedor no sumaba el
  // inset superior. La barra queda fija arriba; los resultados
  // hacen scroll debajo de ella.
  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.lg }]}>
      {/* Campo en píldora (Neón cine): lupa dentro a la izquierda
          y botón de limpiar "×" dentro a la derecha. La búsqueda
          corre sola al escribir (debounce) o con Enter: ya no hay
          botón de buscar aparte. */}
      <View style={styles.searchPill}>
        <Ionicons name="search" size={20} color={colors.muted} />
        <TextInput
          style={styles.input}
          value={query}
          onChangeText={updateQuery}
          placeholder={
            mode === 'person' ? 'Buscar actor o actriz…' : 'Buscar película o serie…'
          }
          placeholderTextColor={colors.muted}
          returnKeyType="search"
          autoComplete="off"
          autoCorrect={false}
          onSubmitEditing={() => (mode === 'person' ? runPersonSearch(query) : runSearch(query))}
        />
        {query ? (
          <Pressable
            style={styles.clearX}
            onPress={() => updateQuery('')}
            accessibilityLabel="Limpiar búsqueda">
            <Text style={styles.clearXText}>×</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.modeRow}>
        <Chip label="Títulos" active={mode === 'title'} onPress={() => switchMode('title')} />
        <Chip label="Persona" active={mode === 'person'} onPress={() => switchMode('person')} />
      </View>

      {mode === 'title' && !showingTextResults ? (
        <View style={styles.filters}>
          <View style={styles.filterRow}>
            <Text style={styles.filterLabel}>TIPO</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <Chip
                label="Películas"
                active={discoverType === 'movie'}
                onPress={() => {
                  setDiscoverType('movie');
                  setGenreId(0);
                }}
              />
              <Chip
                label="Series"
                active={discoverType === 'tv'}
                onPress={() => {
                  setDiscoverType('tv');
                  setGenreId(0);
                }}
              />
            </ScrollView>
          </View>
          <View style={styles.filterRow}>
            <Text style={styles.filterLabel}>AÑO</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <Chip label="Todos" active={year === 'Todos'} onPress={() => setYear('Todos')} />
              {YEARS.map((y) => (
                <Chip key={y} label={y} active={year === y} onPress={() => setYear(y)} />
              ))}
            </ScrollView>
          </View>
          <View style={styles.filterRow}>
            <Text style={styles.filterLabel}>RATING</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {RATINGS.map((r) => (
                <Chip
                  key={r}
                  label={r === 0 ? 'Todos' : r + '+ ★'}
                  active={minRating === r}
                  onPress={() => setMinRating(r)}
                />
              ))}
            </ScrollView>
          </View>
          {/* En el perfil de niño no se elige género: el
          descubrimiento ya es solo familiar (animación y familia). */}
          {isKid ? (
            <Text style={styles.muted}>
              En el perfil de niño solo se muestran títulos familiares (animación y familia).
            </Text>
          ) : (
            <View style={styles.filterRow}>
              <Text style={styles.filterLabel}>GÉNERO</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <Chip label="Todos" active={genreId === 0} onPress={() => setGenreId(0)} />
                {genres.map((g) => (
                  <Chip
                    key={g.id}
                    label={g.name}
                    active={genreId === g.id}
                    onPress={() => setGenreId(g.id)}
                  />
                ))}
              </ScrollView>
            </View>
          )}
          <View style={styles.filterRow}>
            <Text style={styles.filterLabel}>ORDEN</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {SORTS.map((s) => (
                <Chip
                  key={s.key}
                  label={s.label}
                  active={sortKey === s.key}
                  onPress={() => setSortKey(s.key)}
                />
              ))}
            </ScrollView>
          </View>
          <TvPressable
            style={styles.luckyBtn}
            onPress={luckyPick}
            accessibilityLabel="Me siento con suerte">
            <LinearGradient
              colors={gradientColors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.luckyGradient}>
              <Ionicons name="shuffle" size={20} color={colors.white} />
              <Text style={styles.luckyLabel}>
                {luckyLoading ? 'Eligiendo…' : 'Me siento con suerte'}
              </Text>
            </LinearGradient>
          </TvPressable>
          {luckyError ? <Text style={styles.luckyError}>{luckyError}</Text> : null}
        </View>
      ) : null}

      <Text style={styles.heading}>{heading}</Text>

      {mode === 'person' ? (
        <View style={styles.resultsArea}>
          {selectedPerson ? (
            <>
              <TvPressable
                style={styles.backBtn}
                onPress={() => setSelectedPerson(null)}
                accessibilityLabel="Volver a personas">
                <Text style={styles.backLabel}>‹ Volver a personas</Text>
              </TvPressable>
              <Text style={styles.personName}>{selectedPerson.name}</Text>
              {selectedPerson.knownFor.length > 0 ? (
                <TitleGrid items={selectedPerson.knownFor} onSelect={goToDetail} scrollable />
              ) : (
                <Text style={styles.muted}>
                  Esta persona no tiene títulos conocidos en TMDB.
                </Text>
              )}
            </>
          ) : peopleStatus === 'loading' ? (
            <PeopleSkeleton />
          ) : peopleStatus === 'error' && peopleError ? (
            <ErrorBox
              title="La búsqueda de personas falló"
              message={peopleError}
              onRetry={() => runPersonSearch(query)}
              onOpenSettings={() => navigation.navigate('Settings')}
            />
          ) : peopleStatus === 'ok' && people.length === 0 ? (
            <Text style={styles.muted}>
              No encontré a nadie con ese nombre. Prueba con otro nombre.
            </Text>
          ) : peopleStatus === 'ok' ? (
            <FlatList
              data={people}
              keyboardShouldPersistTaps="handled"
              keyExtractor={(p) => 'person-' + p.id}
              renderItem={({ item: p }) => {
                const uri = posterUrl(p.photo);
                return (
                  <TvPressable style={styles.personRow} onPress={() => setSelectedPerson(p)}>
                    {uri ? (
                      <Image
                        source={{ uri }}
                        style={styles.personPhoto}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                        transition={0}
                      />
                    ) : (
                      <View style={[styles.personPhoto, styles.noPhoto]}>
                        <Text style={styles.noPhotoText}>{p.name.slice(0, 1)}</Text>
                      </View>
                    )}
                    <View style={styles.personInfo}>
                      <Text style={styles.personRowName} numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text style={styles.personRowMeta}>
                        {p.knownFor.length > 0
                          ? p.knownFor.length +
                            (p.knownFor.length === 1 ? ' título conocido' : ' títulos conocidos')
                          : 'Sin títulos conocidos'}
                      </Text>
                    </View>
                    <Text style={styles.personArrow}>›</Text>
                  </TvPressable>
                );
              }}
            />
          ) : (
            <Text style={styles.muted}>
              Escribe el nombre de un actor o actriz y toca su foto para ver sus títulos.
            </Text>
          )}
        </View>
      ) : showingTextResults ? (
        <View style={styles.resultsArea}>
          {status === 'loading' ? <GridSkeleton /> : null}
          {status === 'error' && error ? (
            <ErrorBox
              title="La búsqueda falló"
              message={error}
              kind={errorKind}
              onRetry={() => runSearch(query)}
              onOpenSettings={() => navigation.navigate('Settings')}
            />
          ) : null}
          {status === 'ok' && items.length === 0 ? (
            <Text style={styles.muted}>
              No encontré nada con ese nombre. Prueba con otro título o revisa la ortografía.
            </Text>
          ) : null}
          {status === 'ok' && items.length > 0 ? (
            // La cuadrícula con scroll propio: antes su FlatList tenía
            // scrollEnabled=false dentro de un View sin scroll, así que
            // los resultados de abajo no se podían alcanzar con el dedo.
            <TitleGrid items={items} onSelect={goToDetail} scrollable />
          ) : null}
        </View>
      ) : (
        <View style={styles.resultsArea}>
          {discoverStatus === 'loading' ? <GridSkeleton /> : null}
          {discoverStatus === 'error' && discoverError ? (
            <ErrorBox
              title="No se pudo descubrir"
              message={discoverError}
              onRetry={() => loadDiscover(1, false)}
              onOpenSettings={() => navigation.navigate('Settings')}
            />
          ) : null}
          {discoverStatus === 'ok' && discoverItems.length === 0 ? (
            <Text style={styles.muted}>
              No hay títulos con esos filtros. Prueba con un año o género distinto.
            </Text>
          ) : null}
          {discoverStatus === 'ok' && discoverItems.length > 0 ? (
            <TitleGrid
              items={discoverItems}
              onSelect={goToDetail}
              scrollable
              onLoadMore={loadMoreDiscover}
              hasMore={discoverPage < discoverTotalPages}
              loadingMore={discoverLoadingMore}
            />
          ) : null}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: screenPad,
  },
  searchPill: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 24,
    paddingHorizontal: 14,
    minHeight: 52,
  },
  input: {
    flex: 1,
    color: colors.text,
    minHeight: 48,
    fontSize: 16,
  },
  clearX: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearXText: {
    color: colors.muted,
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 24,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: spacing.md,
  },
  chip: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 14,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    overflow: 'hidden',
  },
  chipActive: {
    borderWidth: 0,
    paddingHorizontal: 0,
  },
  // El degradado del chip activo rellena el Pressable.
  chipGradient: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    minHeight: 36,
  },
  chipLabel: {
    color: colors.muted,
    fontWeight: '700',
    fontSize: 14,
  },
  chipLabelActive: {
    color: colors.white,
    fontWeight: '800',
  },
  filters: {
    marginTop: spacing.md,
    gap: 8,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterLabel: {
    color: colors.muted,
    fontWeight: '800',
    fontSize: 11,
    letterSpacing: 1,
    width: 52,
  },
  luckyBtn: {
    borderRadius: 999,
    overflow: 'hidden',
    minHeight: 52,
    marginTop: 4,
  },
  luckyGradient: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 52,
    paddingHorizontal: 18,
  },
  luckyLabel: {
    color: colors.white,
    fontWeight: '800',
    fontSize: 16,
  },
  luckyError: {
    color: colors.muted,
    marginTop: 4,
  },
  heading: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
    marginTop: spacing.lg,
  },
  resultsArea: {
    flex: 1,
  },
  skeletonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: spacing.lg,
  },
  skeletonCard: {
    width: '31%',
    gap: 8,
  },
  skeletonPeople: {
    gap: 8,
    marginTop: spacing.lg,
  },
  skeletonPersonRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  skeletonPersonText: {
    gap: 8,
  },
  muted: {
    color: colors.muted,
    marginTop: spacing.lg,
    lineHeight: 20,
  },
  backBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingRight: 12,
    marginTop: spacing.sm,
  },
  backLabel: {
    color: colors.cyan,
    fontWeight: '700',
  },
  personName: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
    marginBottom: spacing.sm,
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
  },
  personPhoto: {
    width: 56,
    height: 84,
    borderRadius: 12,
    backgroundColor: colors.bgCard,
  },
  noPhoto: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  noPhotoText: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '800',
  },
  personInfo: {
    flex: 1,
  },
  personRowName: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 16,
  },
  personRowMeta: {
    color: colors.muted,
    marginTop: 4,
  },
  personArrow: {
    color: colors.cyan,
    fontSize: 24,
    fontWeight: '800',
  },
});
