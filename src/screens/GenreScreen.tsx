// Página de género: títulos de un género, ordenados por
// popularidad, con "Ver más". Port de la sección genre de App.jsx.

import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import type { TitleItem } from '../types';
import { colors, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { TitleGrid } from '../components/TitleGrid';
import { getByGenrePage } from '../services/tmdb';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootStackParamList, 'Genre'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

export const GenreScreen = ({ route }: Props): React.JSX.Element => {
  const navigation = useNavigation<Nav>();
  const { toggleFav, inMyList } = useApp();
  const { id, tipo, name } = route.params;
  const [items, setItems] = useState<TitleItem[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async (): Promise<void> => {
      setLoading(true);
      setError(null);
      try {
        const first = await getByGenrePage(id, 1, tipo);
        setItems(first.items);
        setPage(first.page);
        setTotalPages(first.totalPages);
      } catch (e: any) {
        setError(e?.message || 'No se pudo cargar el género.');
      }
      setLoading(false);
    };
    load();
  }, [id, tipo]);

  const loadMore = useCallback(async (): Promise<void> => {
    if (loadingMore || page >= totalPages) {
      return;
    }
    setLoadingMore(true);
    try {
      const next = await getByGenrePage(id, page + 1, tipo);
      setItems((prev) => [...prev, ...next.items]);
      setPage(next.page);
      setTotalPages(next.totalPages);
    } catch (e: any) {
      setError(e?.message || 'No se pudo cargar más.');
    }
    setLoadingMore(false);
  }, [loadingMore, page, totalPages, id, tipo]);

  const goToDetail = useCallback(
    (item: TitleItem): void => {
      navigation.navigate('Detail', { type: item.type, id: item.id, title: item.title });
    },
    [navigation],
  );

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.title}>{name}</Text>
      <Text style={styles.subtitle}>
        {tipo === 'tv' ? 'Series' : 'Películas'} de este género, ordenadas por popularidad.
      </Text>
      {loading ? <Text style={styles.muted}>Cargando…</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <TitleGrid
        items={items}
        onSelect={goToDetail}
        isFav={inMyList}
        onToggleFav={toggleFav}
        onLoadMore={loadMore}
        hasMore={page < totalPages}
        loadingMore={loadingMore}
        emptyText="No hay títulos en este género por ahora."
      />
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
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  subtitle: {
    color: colors.muted,
    paddingHorizontal: spacing.lg,
    marginTop: 4,
  },
  muted: {
    color: colors.muted,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.lg,
  },
  error: {
    color: colors.text,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.lg,
  },
});
