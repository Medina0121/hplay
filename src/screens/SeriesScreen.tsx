// Página de Series: filas, géneros y cuadrícula densa con "Ver más".
// Espejo de MoviesScreen para series.

import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { Genre, TitleItem } from '../types';
import { colors, screenPad, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { TitleRow } from '../components/TitleRow';
import { TitleGrid } from '../components/TitleGrid';
import { getDiscoverPage, getPopularTvPage, getTvGenres } from '../services/tmdb';
import { FAMILY_GENRE_IDS } from '../services/pinGate';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export const SeriesScreen = (): React.JSX.Element => {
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
        const all = await getTvGenres();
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
              'tv',
            )
          : await getPopularTvPage(1);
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
            'tv',
          )
        : await getPopularTvPage(page + 1);
      setItems((prev) => [...prev, ...next.items]);
      setPage(next.page);
      setTotalPages(next.totalPages);
    } catch (e: any) {
      setGridError(e?.message || 'No se pudo cargar más series.');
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
      <Text style={styles.title}>Series</Text>
      <Text style={styles.subtitle}>Series populares y en tendencia, con temporadas y episodios.</Text>

      <TitleRow title="Series populares" items={catalog.popularTv} onSelect={goToDetail} />
      <TitleRow
        title="Tendencias en series"
        items={catalog.trending.filter((t) => t.type === 'tv')}
        onSelect={goToDetail}
      />

      <TitleGrid
        title="Todas las series"
        items={items}
        onSelect={goToDetail}
        onLoadMore={loadMore}
        hasMore={page < totalPages}
        loadingMore={loadingMore}
        emptyText={gridError || 'Cargando series…'}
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
                onPress={() => navigation.navigate('Genre', { id: g.id, tipo: 'tv', name: g.name })}>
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
