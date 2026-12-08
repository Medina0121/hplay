// Fila horizontal de títulos (estilo Netflix): título, subtítulo
// opcional y scroll horizontal. Port de Row.jsx del web app.

import React from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import type { TitleItem } from '../types';
import { colors, screenPad, sizes, spacing } from '../theme';
import { MovieCard } from './MovieCard';

interface Props {
  title: string;
  subtitle?: string;
  items: TitleItem[];
  onSelect: (item: TitleItem) => void;
  emptyText?: string;
  showRank?: boolean;
}

export const TitleRow = React.memo(({
  title,
  subtitle,
  items,
  onSelect,
  emptyText,
  showRank,
}: Props): React.JSX.Element | null => {
  if (!items || items.length === 0) {
    return emptyText ? (
      <View style={styles.section}>
        <Text style={styles.heading}>{title}</Text>
        <Text style={styles.muted}>{emptyText}</Text>
      </View>
    ) : null;
  }
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      <FlatList
        data={items}
        horizontal
        showsHorizontalScrollIndicator={false}
        // Virtualización afinada para el Mirati: sin esto cada fila
        // montaba sus 20 tarjetas con imagen a la vez.
        removeClippedSubviews
        maxToRenderPerBatch={3}
        windowSize={3}
        initialNumToRender={4}
        // La primera tarjeta empezaba pegada al borde izquierdo (x=0)
        // mientras el título de la fila lleva padding: en TV se veía
        // cortada. Mismo padding que el encabezado.
        contentContainerStyle={{ paddingHorizontal: screenPad }}
        keyExtractor={(it) => it.type + '-' + it.id}
        renderItem={({ item, index }) => (
          <MovieCard item={item} onSelect={onSelect} rank={showRank ? index + 1 : undefined} />
        )}
      />
    </View>
  );
});

TitleRow.displayName = 'TitleRow';

const styles = StyleSheet.create({
  section: {
    marginTop: spacing.lg,
  },
  heading: {
    color: colors.text,
    fontSize: sizes.titleFont,
    fontWeight: '800',
    paddingHorizontal: screenPad,
    marginBottom: 2,
  },
  subtitle: {
    color: colors.muted,
    fontSize: sizes.smallFont,
    paddingHorizontal: screenPad,
    marginBottom: spacing.sm,
  },
  muted: {
    color: colors.muted,
    paddingHorizontal: screenPad,
  },
});
