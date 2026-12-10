// Cuadrícula densa de títulos con "Ver más" (paginación).
// Port de Grid.jsx del web app. En TV, 5 columnas; en celular, 3.

import React, { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { TitleItem } from '../types';
import { cardGap, colors, isTV, screenPad, sizes, spacing } from '../theme';
import { MovieCard, cardHeightForWidth } from './MovieCard';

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
const GRID_GAP = cardGap;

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

  // Paginación local (quick win 1): sin scroll propio, la
  // cuadrícula vive dentro del ScrollView padre y monta TODAS
  // sus tarjetas a la vez (removeClippedSubviews no se puede
  // encender ahí: dejaría huecos al mover el padre). Se muestran
  // 30 como mucho y "Ver más" añade 30 sin desmontar nada. Si la
  // lista se achica (nueva búsqueda, otro título), el tope vuelve
  // a 30. Con scroll propio no hay tope local: pagina el servidor
  // (Búsqueda, "Ver más" de siempre).
  const [shown, setShown] = useState(30);
  const [prevItemsLen, setPrevItemsLen] = useState(items.length);
  if (items.length !== prevItemsLen) {
    setPrevItemsLen(items.length);
    if (items.length < prevItemsLen) {
      setShown(30);
    }
  }
  const visibleItems = scrollable ? items : items.slice(0, shown);
  const hasLocalMore = !scrollable && items.length > shown;

  // Alto de cada fila para getItemLayout (quick win 6): póster
  // 2:3 (+ texto debajo en Fase 2) y el margen entre filas. El
  // encabezado vive fuera de la FlatList, así que los offsets
  // cuadran con el contenido de la lista.
  const rowHeight = cardHeightForWidth(cardWidth) + 14;

  return (
    <View
      style={[styles.section, scrollable && styles.sectionScrollable]}
      onLayout={(e) => setSectionWidth(e.nativeEvent.layout.width)}>
      {title ? <Text style={styles.heading}>{title}</Text> : null}
      {items.length === 0 ? (
        <Text style={styles.muted}>{emptyText || 'No hay títulos por aquí.'}</Text>
      ) : (
        <FlatList
          data={visibleItems}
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
          getItemLayout={(_data, index) => {
            const row = Math.floor(index / numColumns);
            return { length: rowHeight, offset: rowHeight * row, index };
          }}
          keyExtractor={(it) => it.type + '-' + it.id}
          columnWrapperStyle={styles.row}
          renderItem={({ item }) => (
            <MovieCard item={item} onSelect={onSelect} width={cardWidth} />
          )}
          ListFooterComponent={
            hasLocalMore ? (
              <Pressable style={styles.moreBtn} onPress={() => setShown((s) => s + 30)}>
                <Text style={styles.moreLabel}>Ver más</Text>
              </Pressable>
            ) : hasMore ? (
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
    borderRadius: 999,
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
