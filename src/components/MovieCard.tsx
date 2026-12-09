// Tarjeta de título: solo el póster 2:3 con tamaño fijo (o el ancho
// que le pase la cuadrícula que mide su contenedor). Sin texto
// debajo: el título ya se lee en el propio póster, y el año y el
// corazón estorbaban y llenaban la fila. El corazón de Mi Lista vive
// en la ficha del título, no en la tarjeta. En TV, el foco del
// control remoto pinta el borde con el degradado (vía onFocus/onBlur).

import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { TitleItem } from '../types';
import { colors, gradientColors, sizes } from '../theme';
import { IMG_W185, posterUrl } from '../services/tmdb';
import { useApp } from '../state/AppProvider';

interface Props {
  item: TitleItem;
  onSelect: (item: TitleItem) => void;
  rank?: number;
  // Ancho medido por el contenedor (TitleGrid). Sin él, la tarjeta
  // usa el fijo de sizes.cardWidth con su marginRight de 10 (filas
  // horizontales). Con él, el marginRight se quita: la separación la
  // pone el gap de la cuadrícula.
  width?: number;
}

// React.memo: las filas re-renderizan al cambiar el catálogo; la
// tarjeta solo cambia si cambia su título o su ancho. La imagen es
// expo-image (caché en disco + downsampling) en vez de Image: en el
// Mirati con 1 GB de RAM, decenas de pósters con Image se trababan.
export const MovieCard = React.memo(({ item, onSelect, rank, width }: Props): React.JSX.Element => {
  const [focused, setFocused] = useState(false);
  // Si el póster falla (red lenta, TMDB caído), antes quedaba la
  // tarjeta en negro/gris vacía. Ahora se muestra el título.
  const [imgFailed, setImgFailed] = useState(false);
  // Modo bajo datos (v1.4.0, Fase 1): pósters en w185 en vez de
  // w342. Se aplica igual en Home (Seguir viendo), Historial, la
  // ficha de Detalle y el respaldo del héroe: cualquier póster
  // pasa por posterUrl con el tamaño según settings.lowData. La
  // fase 3 usará el mismo flag para desactivar el autoplay de
  // tráilers; los backdrops (w780) no cambian.
  const { settings } = useApp();
  const uri = posterUrl(item.poster, settings.lowData ? IMG_W185 : undefined);
  const showImage = Boolean(uri) && !imgFailed;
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
        {showImage ? (
          <Image
            source={{ uri }}
            style={styles.poster}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={0}
            recyclingKey={uri}
            onError={() => setImgFailed(true)}
          />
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
    </View>
  );
});

MovieCard.displayName = 'MovieCard';

const styles = StyleSheet.create({
  wrap: {
    width: sizes.cardWidth,
    marginRight: 10,
    borderRadius: sizes.cardRadius,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  wrapFocused: {
    borderColor: colors.cyan,
    borderWidth: 3,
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
