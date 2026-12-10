// Página de Películas: filas, géneros y cuadrícula densa con "Ver más".
// Port de la sección movies de App.jsx del web app.
//
// Quick win 1: la pantalla ES una FlatList virtualizada con 3
// columnas (la cuadrícula es el cuerpo de la lista, no una lista
// anidada dentro de un ScrollView). El encabezado (título,
// géneros y las 3 filas) vive en ListHeaderComponent y el "Ver
// más" del servidor en el pie: fuera de pantalla, las tarjetas se
// desmontan. Sin getItemLayout aquí: la altura del encabezado es
// dinámica (las filas cargan después) y los offsets quedarían
// mal; TitleRow y TitleGrid sí lo llevan (quick win 6).

import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { Genre, TitleItem } from '../types';
import { cardGap, colors, screenPad, sizes, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { TitleRow } from '../components/TitleRow';
import { MovieCard } from '../components/MovieCard';
import { getDiscoverPage, getMovieGenres, getPopularMoviesPage } from '../services/tmdb';
import { FAMILY_GENRE_IDS } from '../services/pinGate';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const NUM_COLUMNS = 3;
const GRID_GAP = cardGap;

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
  // Ancho real de la pantalla para repartirlo entre las 3
  // columnas (misma fórmula que TitleGrid): en pantallas angostas
  // el fijo de 122 no cabe y la tercera columna se cortaba.
  const [listWidth, setListWidth] = useState(0);
  const cardWidth = Math.min(
    sizes.cardWidth,
    listWidth > 0
      ? Math.floor((listWidth - screenPad * 2 - (NUM_COLUMNS - 1) * GRID_GAP) / NUM_COLUMNS)
      : sizes.cardWidth,
  );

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

  const goToGenre = useCallback(
    (g: Genre): void => {
      navigation.navigate('Genre', { id: g.id, tipo: 'movie', name: g.name });
    },
    [navigation],
  );

  return (
    <View style={styles.container} onLayout={(e) => setListWidth(e.nativeEvent.layout.width)}>
      <FlatList
        data={items}
        numColumns={NUM_COLUMNS}
        removeClippedSubviews
        maxToRenderPerBatch={8}
        windowSize={7}
        initialNumToRender={9}
        keyExtractor={(it) => it.type + '-' + it.id}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <>
            <Text style={styles.title}>Películas</Text>
            <Text style={styles.subtitle}>Lo más popular, lo mejor valorado y los estrenos en cines.</Text>

            {genres.length > 0 ? (
              <View style={styles.genres}>
                <Text style={styles.genresTitle}>Explorar por género</Text>
                <View style={styles.chips}>
                  {genres.map((g) => (
                    <Pressable key={g.id} style={styles.chip} onPress={() => goToGenre(g)}>
                      <Text style={styles.chipText}>{g.name}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            <TitleRow title="Populares" items={catalog.popularMovies} onSelect={goToDetail} />
            <TitleRow title="Mejor valoradas" items={catalog.topRated} onSelect={goToDetail} />
            <TitleRow title="Ahora en cines" items={catalog.nowPlaying} onSelect={goToDetail} />

            <Text style={styles.gridTitle}>Todas las películas</Text>
          </>
        }
        renderItem={({ item }) => (
          <MovieCard item={item} onSelect={goToDetail} width={cardWidth} />
        )}
        ListEmptyComponent={
          <Text style={styles.empty}>{gridError || 'Cargando películas…'}</Text>
        }
        ListFooterComponent={
          <>
            {gridError ? <Text style={styles.error}>{gridError}</Text> : null}
            {page < totalPages && items.length > 0 ? (
              <Pressable style={styles.moreBtn} onPress={loadMore} disabled={loadingMore}>
                <Text style={styles.moreLabel}>
                  {loadingMore ? 'Cargando…' : 'Ver más'}
                </Text>
              </Pressable>
            ) : null}
            <View style={{ height: 24 }} />
          </>
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingBottom: 24,
  },
  row: {
    justifyContent: 'flex-start',
    gap: GRID_GAP,
    marginBottom: 14,
    paddingHorizontal: screenPad,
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
  gridTitle: {
    color: colors.text,
    fontSize: sizes.titleFont,
    fontWeight: '800',
    paddingHorizontal: screenPad,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  empty: {
    color: colors.muted,
    paddingHorizontal: screenPad,
    marginTop: spacing.lg,
  },
  error: {
    color: colors.muted,
    paddingHorizontal: screenPad,
    marginTop: 8,
  },
  moreBtn: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: screenPad,
    marginTop: 4,
  },
  moreLabel: {
    color: colors.text,
    fontWeight: '700',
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
