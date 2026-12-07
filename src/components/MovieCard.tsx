// Tarjeta de título: póster 2:3 con tamaño fijo (o el ancho que le
// pase la cuadrícula que mide su contenedor), título a 2 líneas,
// rating y botón de Mi Lista. En TV, el foco del control remoto
// pinta el borde con el degradado (vía onFocus/onBlur).

import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { TitleItem } from '../types';
import { colors, gradientColors, sizes } from '../theme';
import { posterUrl } from '../services/tmdb';

interface Props {
  item: TitleItem;
  onSelect: (item: TitleItem) => void;
  isFav: boolean;
  onToggleFav: (item: TitleItem) => void;
  rank?: number;
  // Ancho medido por el contenedor (TitleGrid). Sin él, la tarjeta
  // usa el fijo de sizes.cardWidth con su marginRight de 10 (filas
  // horizontales). Con él, el marginRight se quita: la separación la
  // pone el gap de la cuadrícula.
  width?: number;
}

export const MovieCard = ({
  item,
  onSelect,
  isFav,
  onToggleFav,
  rank,
  width,
}: Props): React.JSX.Element => {
  const [focused, setFocused] = useState(false);
  const uri = posterUrl(item.poster);
  return (
    <View
      style={[
        styles.wrap,
        focused && styles.wrapFocused,
        width !== undefined ? { width, marginRight: 0 } : null,
      ]}>
      <Pressable
        style={styles.card}
        onPress={() => onSelect(item)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}>
        {uri ? (
          <Image source={{ uri }} style={styles.poster} resizeMode="cover" />
        ) : (
          <View style={[styles.poster, styles.noPoster]}>
            <Text style={styles.noPosterText} numberOfLines={3}>
              {item.title}
            </Text>
          </View>
        )}
        <View style={styles.badges}>
          <View style={styles.hdBadge}>
            <Text style={styles.hdText}>HD</Text>
          </View>
          {item.rating ? (
            <View style={styles.ratingBadge}>
              <Text style={styles.ratingText}>★ {item.rating}</Text>
            </View>
          ) : null}
        </View>
        {rank !== undefined ? (
          <Text style={styles.rank} pointerEvents="none">
            {rank}
          </Text>
        ) : null}
      </Pressable>
      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>
        <View style={styles.metaRow}>
          <Text style={styles.meta} numberOfLines={1}>
            {item.year}
            {item.type === 'tv' ? ' · Serie' : ''}
          </Text>
          <Pressable
            style={styles.favBtn}
            onPress={() => onToggleFav(item)}
            hitSlop={8}
            accessibilityLabel={isFav ? 'Quitar de Mi Lista' : 'Agregar a Mi Lista'}>
            <Text style={[styles.favText, isFav && styles.favActive]}>{isFav ? '♥' : '♡'}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    width: sizes.cardWidth,
    marginRight: 10,
    borderRadius: sizes.cardRadius,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  wrapFocused: {
    borderColor: colors.red,
  },
  card: {
    borderRadius: sizes.cardRadius,
    overflow: 'hidden',
    backgroundColor: colors.bgCard,
  },
  poster: {
    width: '100%',
    aspectRatio: 2 / 3,
    backgroundColor: colors.bgCard,
  },
  noPoster: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  noPosterText: {
    color: colors.text,
    fontWeight: '700',
    textAlign: 'center',
  },
  badges: {
    position: 'absolute',
    top: 6,
    left: 6,
    right: 6,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  hdBadge: {
    backgroundColor: colors.black,
    borderWidth: 1,
    borderColor: colors.cyan,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  hdText: {
    color: colors.cyan,
    fontSize: 10,
    fontWeight: '800',
  },
  ratingBadge: {
    backgroundColor: 'rgba(0,0,0,0.75)',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  ratingText: {
    color: '#ffd700',
    fontSize: 11,
    fontWeight: '700',
  },
  rank: {
    position: 'absolute',
    left: -6,
    bottom: -8,
    fontSize: 64,
    fontWeight: '900',
    color: colors.bg,
    textShadowColor: colors.red,
    textShadowOffset: { width: 2, height: 2 },
    textShadowRadius: 0,
  },
  info: {
    paddingTop: 6,
  },
  title: {
    color: colors.text,
    fontSize: sizes.bodyFont,
    fontWeight: '700',
    minHeight: sizes.bodyFont * 2 * 1.25,
    lineHeight: sizes.bodyFont * 1.25,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  meta: {
    color: colors.muted,
    fontSize: sizes.smallFont,
    flex: 1,
  },
  favBtn: {
    minWidth: sizes.touchMin,
    minHeight: sizes.touchMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  favText: {
    color: colors.muted,
    fontSize: 20,
  },
  favActive: {
    color: colors.pink,
  },
  gradBtn: {
    borderRadius: 10,
    overflow: 'hidden',
    minHeight: 48,
  },
  gradInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  gradLabel: {
    color: colors.white,
    fontWeight: '800',
    fontSize: 16,
  },
});

// Botón con degradado (se usa en Reproducir y acciones principales).
export const GradientButton = ({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}): React.JSX.Element => (
  <Pressable onPress={onPress} style={styles.gradBtn}>
    <LinearGradient
      colors={gradientColors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={styles.gradInner}>
      <Text style={styles.gradLabel}>{label}</Text>
    </LinearGradient>
  </Pressable>
);
