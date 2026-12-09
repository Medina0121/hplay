// Página de Películas: filas, géneros y cuadrícula densa con "Ver más".
// Port de la sección movies de App.jsx del web app.

import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { Genre, TitleItem } from '../types';
import { colors, screenPad, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { TitleRow } from '../components/TitleRow';
import { TitleGrid } from '../components/TitleGrid';
import { getDiscoverPage, getMovieGenres, getPopularMoviesPage } from '../services/tmdb';
import { FAMILY_GENRE_IDS } from '../services/pinGate';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export const MoviesScreen = (): React.JSX.Element => {
  const navigation = useNavigation<Nav>();
  const { catalog, activeProfile } = useApp();
  const isKid = activeProfile?.isKid ?? false;
  const [genres, setGenres] = useState<Genre[]>([]);
  const [items, setItems] = useState<TitleItem[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [gridError, setGridError] = useState<string | null>(null);

  useEffect(() => {
    const load = async (): Promise<void> => {
      try {
        const all = await getMovieGenres();
        // Modo niños (Fase 3): solo Animación (16) y Familia (10751).
        setGenres(isKid ? all.filter((g) => FAMILY_GENRE_IDS.includes(g.id)) : all);
      } catch {
        setGenres([]);
      }
      try {
        // Modo niños: la cuadrícula también es solo familiar.
        const first = isKid
          ? await getDiscoverPage(
              { with_genres: '16,10751', sort_by: 'popularity.desc' },
              1,
              'movie',
            )
          : await getPopularMoviesPage(1);
        setItems(first.items);
        setPage(first.page);
        setTotalPages(first.totalPages);
      } catch (e: any) {
        setGridError(e?.message || 'No se pudo cargar la cuadrícula.');
      }
    };
    load();
  }, [isKid]);

  const loadMore = useCallback(async (): Promise<void> => {
    if (loadingMore || page >= totalPages) {
      return;
    }
    setLoadingMore(true);
    setGridError(null);
    try {
      const next = isKid
        ? await getDiscoverPage(
            { with_genres: '16,10751', sort_by: 'popularity.desc' },
            page + 1,
            'movie',
          )
        : await getPopularMoviesPage(page + 1);
      setItems((prev) => [...prev, ...next.items]);
      setPage(next.page);
      setTotalPages(next.totalPages);
    } catch (e: any) {
      setGridError(e?.message || 'No se pudo cargar más películas.');
    }
    setLoadingMore(false);
  }, [loadingMore, page, totalPages, isKid]);

  const goToDetail = useCallback(
    (item: TitleItem): void => {
      navigation.navigate('Detail', { type: item.type, id: item.id, title: item.title });
    },
    [navigation],
  );

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.title}>Películas</Text>
      <Text style={styles.subtitle}>Lo más popular, lo mejor valorado y los estrenos en cines.</Text>

      <TitleRow title="Populares" items={catalog.popularMovies} onSelect={goToDetail} />
      <TitleRow title="Mejor valoradas" items={catalog.topRated} onSelect={goToDetail} />
      <TitleRow title="Ahora en cines" items={catalog.nowPlaying} onSelect={goToDetail} />

      <TitleGrid
        title="Todas las películas"
        items={items}
        onSelect={goToDetail}
        onLoadMore={loadMore}
        hasMore={page < totalPages}
        loadingMore={loadingMore}
        emptyText={gridError || 'Cargando películas…'}
      />
      {gridError ? <Text style={styles.error}>{gridError}</Text> : null}

      {genres.length > 0 ? (
        <View style={styles.genres}>
          <Text style={styles.genresTitle}>Explorar por género</Text>
          <View style={styles.chips}>
            {genres.map((g) => (
              <Pressable
                key={g.id}
                style={styles.chip}
                onPress={() => navigation.navigate('Genre', { id: g.id, tipo: 'movie', name: g.name })}>
                <Text style={styles.chipText}>{g.name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      <View style={{ height: 24 }} />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  title: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '900',
    paddingHorizontal: screenPad,
    paddingTop: spacing.lg,
  },
  subtitle: {
    color: colors.muted,
    paddingHorizontal: screenPad,
    marginTop: 4,
  },
  error: {
    color: colors.muted,
    paddingHorizontal: screenPad,
    marginTop: 8,
  },
  genres: {
    marginTop: spacing.lg,
    paddingHorizontal: screenPad,
  },
  genresTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 8,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
  },
  chipText: {
    color: colors.text,
    fontWeight: '700',
  },
});
