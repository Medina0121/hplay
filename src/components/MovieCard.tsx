// Tarjeta de título: solo el póster 2:3 con tamaño fijo (o el ancho
// que le pase la cuadrícula que mide su contenedor). Sin texto
// debajo: el título ya se lee en el propio póster, y el año y el
// corazón estorbaban y llenaban la fila. El corazón de Mi Lista vive
// en la ficha del título, no en la tarjeta. En TV, el foco del
// control remoto pinta el borde con el degradado (vía onFocus/onBlur).

import React, { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import type { PressableProps } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { TitleItem } from '../types';
import { cardGap, colors, gradientColors, isTV, sizes } from '../theme';
import { posterUrl } from '../services/tmdb';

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

// Alto del bloque de texto debajo del póster (Neón cine, solo
// celular): título a 2 líneas (34) + meta (16) + márgenes (8).
// En TV la tarjeta es solo póster y es 0. Las listas (TitleRow,
// TitleGrid) calculan su getItemLayout con esta constante, así
// que el alto de cada tarjeta es fijo y conocido.
// Título 13/700 a 2 líneas (lineHeight 17, minHeight 34) y meta
// 12/600 a 1 línea (lineHeight 16, minHeight 16): con el texto
// vacío la tarjeta mide lo mismo y las filas no se descuadran.
export const CARD_TEXT_HEIGHT = isTV ? 0 : 58;

// Alto total de una tarjeta dado su ancho: póster 2:3 + texto
// debajo (0 en TV). Lo usan TitleRow/TitleGrid para su
// getItemLayout: las tarjetas tienen tamaño fijo conocido, así
// que la lista no tiene que medir cada ítem al hacer scroll.
export const cardHeightForWidth = (width: number): number =>
  width * 1.5 + CARD_TEXT_HEIGHT;

// Animación de presión (Neón cine, sin librerías nuevas): al
// tocar, escala a 0.96 con Animated y vuelve a 1 al soltar.
// Solo en celular: en TV no hay toque y el foco ya es visible.
export const PressScale = ({
  children,
  onPressIn,
  onPressOut,
  ...rest
}: PressableProps): React.JSX.Element => {
  const [scale] = useState(() => new Animated.Value(1));
  const animate = (to: number): void => {
    if (isTV) {
      return;
    }
    Animated.timing(scale, { toValue: to, duration: 100, useNativeDriver: true }).start();
  };
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        {...rest}
        onPressIn={(e) => {
          animate(0.96);
          onPressIn?.(e);
        }}
        onPressOut={(e) => {
          animate(1);
          onPressOut?.(e);
        }}>
        {children}
      </Pressable>
    </Animated.View>
  );
};

// Esqueleto de carga (quick win 7): rectángulo gris oscuro con
// pulso, en vez del texto "Cargando…". Sin librerías nuevas: solo
// Animated. Se usa en Inicio, Detalle y Buscar mientras llega
// TMDB.
export const Skeleton = ({
  width,
  height,
  radius,
  style,
}: {
  width?: number | string;
  height?: number | string;
  radius?: number;
  style?: object;
}): React.JSX.Element => {
  const [opacity] = useState(() => new Animated.Value(0.4));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [opacity]);
  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius ?? 8,
          backgroundColor: colors.bgCard,
          opacity,
        },
        style,
      ]}
    />
  );
};

// React.memo: las filas re-renderizan al cambiar el catálogo; la
// tarjeta solo cambia si cambia su título o su ancho. La imagen es
// expo-image (caché en disco + downsampling) en vez de Image: en el
// Mirati con 1 GB de RAM, decenas de pósters con Image se trababan.
export const MovieCard = React.memo(({ item, onSelect, rank, width }: Props): React.JSX.Element => {
  const [focused, setFocused] = useState(false);
  // Si el póster falla (red lenta, TMDB caído), antes quedaba la
  // tarjeta en negro/gris vacía. Ahora se muestra el título.
  const [imgFailed, setImgFailed] = useState(false);
  // Pósters en w185 por defecto (quick win 4): las tarjetas miden
  // 122-168 px y w342 era el doble de píxel del necesario. En
  // modo bajo datos ya era w185; ahora es el tamaño de todas las
  // listas. Solo la ficha de Detalle pide w342 explícito.
  const uri = posterUrl(item.poster);
  const showImage = Boolean(uri) && !imgFailed;
  // Escala de presión (Neón cine): 0.96 al tocar, 1 al soltar.
  const [scale] = useState(() => new Animated.Value(1));
  const animatePress = (to: number): void => {
    if (isTV) {
      return;
    }
    Animated.timing(scale, { toValue: to, duration: 100, useNativeDriver: true }).start();
  };
  const metaParts = [item.year, item.rating ? '★ ' + item.rating : null].filter(Boolean);
  return (
    <Animated.View
      style={[
        styles.wrap,
        focused && styles.wrapFocused,
        width !== undefined ? { width, marginRight: 0 } : null,
        { transform: [{ scale }] },
      ]}>
      <Pressable
        style={styles.card}
        onPress={() => onSelect(item)}
        onPressIn={() => animatePress(0.96)}
        onPressOut={() => animatePress(1)}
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
      {/* Título y meta debajo del póster (Neón cine, solo
          celular): antes el título solo se leía en el propio
          póster. En TV la tarjeta sigue siendo solo póster. */}
      {!isTV ? (
        <>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={styles.cardMeta} numberOfLines={1}>
            {metaParts.join(' · ')}
          </Text>
        </>
      ) : null}
    </Animated.View>
  );
});

MovieCard.displayName = 'MovieCard';

const styles = StyleSheet.create({
  wrap: {
    width: sizes.cardWidth,
    marginRight: cardGap,
    borderRadius: sizes.cardRadius,
    borderWidth: 1,
    borderColor: colors.border,
    // Sombra suave (Neón cine, solo celular): antes el póster
    // se perdía contra el fondo. En TV no hay sombra.
    ...(isTV
      ? null
      : {
          elevation: 4,
          shadowColor: '#000000',
          shadowOpacity: 0.25,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 2 },
        }),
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
  // Título 13/700 a 2 líneas + meta 12/600 debajo del póster
  // (Neón cine, solo celular). Alturas fijas (ver
  // CARD_TEXT_HEIGHT): la tarjeta mide lo mismo con el texto
  // vacío y las filas no se descuadran.
  cardTitle: {
    color: colors.text,
    fontSize: sizes.cardTitleFont,
    fontWeight: '700',
    lineHeight: 17,
    minHeight: 34,
    marginTop: 6,
  },
  cardMeta: {
    color: colors.muted,
    fontSize: sizes.cardMetaFont,
    fontWeight: '600',
    lineHeight: 16,
    minHeight: 16,
    marginTop: 2,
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
    color: colors.gold,
    fontSize: 11,
    fontWeight: '700',
  },
  // Top 10: el número grande ahora es blanco con sombra roja
  // (antes negro con sombra roja, poco legible). Un degradado de
  // verdad en el texto exigiría una librería nueva; esto es lo
  // más cercano con lo que hay.
  rank: {
    position: 'absolute',
    left: -6,
    bottom: -8,
    fontSize: 64,
    fontWeight: '900',
    color: colors.white,
    textShadowColor: colors.red,
    textShadowOffset: { width: 2, height: 2 },
    textShadowRadius: 0,
  },
  gradBtn: {
    borderRadius: 999,
    overflow: 'hidden',
    minHeight: 48,
    flex: 1,
    // Sombra suave (Neón cine, solo celular).
    ...(isTV
      ? null
      : {
          elevation: 4,
          shadowColor: '#000000',
          shadowOpacity: 0.25,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 2 },
        }),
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
  <PressScale onPress={onPress} style={styles.gradBtn}>
    <LinearGradient
      colors={gradientColors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={styles.gradInner}>
      <Text style={styles.gradLabel}>{label}</Text>
    </LinearGradient>
  </PressScale>
);
