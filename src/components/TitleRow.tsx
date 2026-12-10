// Fila horizontal de títulos (estilo Netflix): título, subtítulo
// opcional y scroll horizontal. Port de Row.jsx del web app.

import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { TitleItem } from '../types';
import { cardGap, colors, screenPad, sectionGap, sizes, spacing } from '../theme';
import { MovieCard } from './MovieCard';

// Ancho de cada tarjeta en la fila + su separación: las tarjetas
// tienen tamaño fijo conocido (sizes.cardWidth con su marginRight),
// así que la lista no tiene que medir cada ítem al hacer scroll
// (quick win 6).
const ITEM_STRIDE = sizes.cardWidth + cardGap;

interface Props {
  title: string;
  subtitle?: string;
  items: TitleItem[];
  onSelect: (item: TitleItem) => void;
  emptyText?: string;
  showRank?: boolean;
  // "Ver todo ›" a la derecha del encabezado, cuando la fila
  // tiene pantalla propia (Neón cine).
  onSeeAll?: () => void;
}

export const TitleRow = React.memo(({
  title,
  subtitle,
  items,
  onSelect,
  emptyText,
  showRank,
  onSeeAll,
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
      <View style={styles.head}>
        <Text style={[styles.heading, styles.headHeading]}>{title}</Text>
        {onSeeAll ? (
          <Pressable onPress={onSeeAll} accessibilityLabel={'Ver todo: ' + title}>
            <Text style={styles.seeAll}>Ver todo ›</Text>
          </Pressable>
        ) : null}
      </View>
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
        getItemLayout={(_data, index) => ({
          length: ITEM_STRIDE,
          offset: ITEM_STRIDE * index,
          index,
        })}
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
    marginTop: sectionGap,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: screenPad,
    marginBottom: 2,
    gap: 12,
  },
  heading: {
    color: colors.text,
    fontSize: sizes.titleFont,
    fontWeight: '800',
    paddingHorizontal: screenPad,
    marginBottom: 2,
  },
  // Encabezado dentro de la fila: el padding ya lo pone `head`.
  headHeading: {
    paddingHorizontal: 0,
    marginBottom: 0,
    flex: 1,
  },
  seeAll: {
    color: colors.cyan,
    fontWeight: '700',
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
