// Cuadrícula densa de títulos con "Ver más" (paginación).
// Port de Grid.jsx del web app. En TV, 5 columnas; en celular, 3.

import React from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { TitleItem } from '../types';
import { colors, isTV, sizes, spacing } from '../theme';
import { MovieCard } from './MovieCard';

interface Props {
  title?: string;
  items: TitleItem[];
  onSelect: (item: TitleItem) => void;
  isFav: (id: number, type: string) => boolean;
  onToggleFav: (item: TitleItem) => void;
  onLoadMore?: () => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  emptyText?: string;
}

const numColumns = isTV ? 5 : 3;

export const TitleGrid = ({
  title,
  items,
  onSelect,
  isFav,
  onToggleFav,
  onLoadMore,
  hasMore,
  loadingMore,
  emptyText,
}: Props): React.JSX.Element => (
  <View style={styles.section}>
    {title ? <Text style={styles.heading}>{title}</Text> : null}
    {items.length === 0 ? (
      <Text style={styles.muted}>{emptyText || 'No hay títulos por aquí.'}</Text>
    ) : (
      <FlatList
        data={items}
        numColumns={numColumns}
        scrollEnabled={false}
        keyExtractor={(it) => it.type + '-' + it.id}
        columnWrapperStyle={styles.row}
        renderItem={({ item }) => (
          <MovieCard
            item={item}
            onSelect={onSelect}
            isFav={isFav(item.id, item.type)}
            onToggleFav={onToggleFav}
          />
        )}
        ListFooterComponent={
          hasMore ? (
            <Pressable
              style={styles.moreBtn}
              onPress={onLoadMore}
              disabled={Boolean(loadingMore)}>
              {loadingMore ? (
                <ActivityIndicator color={colors.text} />
              ) : (
                <Text style={styles.moreLabel}>Ver más</Text>
              )}
            </Pressable>
          ) : undefined
        }
      />
    )}
  </View>
);

const styles = StyleSheet.create({
  section: {
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  heading: {
    color: colors.text,
    fontSize: sizes.titleFont,
    fontWeight: '800',
    marginBottom: spacing.sm,
  },
  row: {
    justifyContent: 'flex-start',
    gap: 10,
    marginBottom: 14,
  },
  muted: {
    color: colors.muted,
  },
  moreBtn: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  moreLabel: {
    color: colors.text,
    fontWeight: '700',
  },
});
