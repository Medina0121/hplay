// Cuadrícula densa de títulos con "Ver más" (paginación).
// Port de Grid.jsx del web app. En TV, 5 columnas; en celular, 3.

import React, { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { TitleItem } from '../types';
import { colors, isTV, screenPad, sizes, spacing } from '../theme';
import { MovieCard } from './MovieCard';

interface Props {
  title?: string;
  items: TitleItem[];
  onSelect: (item: TitleItem) => void;
  onLoadMore?: () => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  emptyText?: string;
  // scrollable: la cuadrícula hace scroll por sí misma (búsqueda).
  // Sin él, la lista está apagada y el scroll lo lleva el
  // ScrollView padre (fichas, Películas, Series). Encender el
  // scroll en esos padres rompería el gesto, así que por defecto
  // sigue apagado.
  scrollable?: boolean;
}

const numColumns = isTV ? 5 : 3;
const GRID_GAP = 10;

export const TitleGrid = React.memo(({
  title,
  items,
  onSelect,
  onLoadMore,
  hasMore,
  loadingMore,
  emptyText,
  scrollable,
}: Props): React.JSX.Element => {
  const [sectionWidth, setSectionWidth] = useState(0);
  // Ancho real de cada tarjeta: el fijo (122 en celular) NO cabe en
  // 3 columnas en pantallas angostas (3×122 + separaciones = 416 >
  // ~330 disponibles) y la tercera columna se cortaba en el borde
  // derecho (visto en el celular 6 dic 2026). Se mide la sección y
  // se reparte su ancho entre las columnas. Las tarjetas solo se
  // achican para caber, nunca crecen: en pantallas anchas (TV)
  // quedan en el tamaño fijo de siempre.
  const measured =
    sectionWidth > 0
      ? Math.floor(
          (sectionWidth - screenPad * 2 - (numColumns - 1) * GRID_GAP) / numColumns,
        )
      : sizes.cardWidth;
  const cardWidth = Math.min(sizes.cardWidth, measured);

  return (
    <View
      style={[styles.section, scrollable && styles.sectionScrollable]}
      onLayout={(e) => setSectionWidth(e.nativeEvent.layout.width)}>
      {title ? <Text style={styles.heading}>{title}</Text> : null}
      {items.length === 0 ? (
        <Text style={styles.muted}>{emptyText || 'No hay títulos por aquí.'}</Text>
      ) : (
        <FlatList
          data={items}
          numColumns={numColumns}
          scrollEnabled={Boolean(scrollable)}
          // Con teclado abierto (búsqueda), el primer toque en una
          // tarjeta debe elegirla, no solo cerrar el teclado.
          keyboardShouldPersistTaps="handled"
          // Virtualización solo cuando esta lista hace scroll: con
          // scrollEnabled=false, recortar hijos en blanco al mover
          // el ScrollView padre dejaría huecos en la cuadrícula.
          removeClippedSubviews={Boolean(scrollable)}
          maxToRenderPerBatch={8}
          windowSize={7}
          initialNumToRender={9}
          keyExtractor={(it) => it.type + '-' + it.id}
          columnWrapperStyle={styles.row}
          renderItem={({ item }) => (
            <MovieCard item={item} onSelect={onSelect} width={cardWidth} />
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
});

TitleGrid.displayName = 'TitleGrid';

const styles = StyleSheet.create({
  section: {
    marginTop: spacing.lg,
    paddingHorizontal: screenPad,
  },
  // Con scroll propio, la sección llena el espacio que queda en la
  // pantalla: sin flex:1 la lista mediría lo que miden sus hijos y
  // no habría área para deslizar.
  sectionScrollable: {
    flex: 1,
  },
  heading: {
    color: colors.text,
    fontSize: sizes.titleFont,
    fontWeight: '800',
    marginBottom: spacing.sm,
  },
  row: {
    justifyContent: 'flex-start',
    gap: GRID_GAP,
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
