// Carrusel infinito del hero: las 5 tendencias con backdrop.
// Avanza solo cada 6 s y vuelve del último al primero sin salto.
// El usuario lo mueve con flechas y puntos; en el celular, con el
// dedo (FlatList con paging). Se pausa al interactuar y 3 s después
// vuelve a avanzar solo. Port de Hero.jsx del web app.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  ImageBackground,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import type { TitleItem } from '../types';
import { colors, sizes, spacing } from '../theme';
import { backdropUrl } from '../services/tmdb';

interface Props {
  items: TitleItem[];
  onPlay: (item: TitleItem) => void;
  onInfo: (item: TitleItem) => void;
}

export const HeroCarousel = ({ items, onPlay, onInfo }: Props): React.JSX.Element => {
  const slides = (items || []).filter((it) => it && it.backdrop).slice(0, 5);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const listRef = useRef<FlatList<TitleItem> | null>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Ancho real del contenedor, no de la ventana: en TV la barra
  // lateral quita ~220 px y las diapositivas con el ancho de la
  // ventana se salían de la pantalla. Se mide con onLayout.
  const [width, setWidth] = useState(Dimensions.get('window').width);
  const count = slides.length;

  const goTo = useCallback(
    (next: number): void => {
      if (count === 0) {
        return;
      }
      const target = ((next % count) + count) % count;
      setIndex(target);
      listRef.current?.scrollToIndex({ index: target, animated: true });
    },
    [count],
  );

  const goNext = useCallback((): void => goTo(index + 1), [goTo, index]);
  const goPrev = useCallback((): void => goTo(index - 1), [goTo, index]);

  useEffect(() => {
    if (index >= count) {
      setIndex(0);
    }
  }, [count, index]);

  // Avance automático: solo con más de una diapositiva y sin pausa.
  useEffect(() => {
    if (count <= 1 || paused) {
      return undefined;
    }
    const timer = setInterval(goNext, 6000);
    return () => clearInterval(timer);
  }, [count, paused, goNext]);

  useEffect(
    () => (): void => {
      if (resumeTimerRef.current) {
        clearTimeout(resumeTimerRef.current);
      }
    },
    [],
  );

  // Interactuar pausa el avance; 3 s después vuelve solo.
  const pauseForTouch = (): void => {
    setPaused(true);
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = setTimeout(() => setPaused(false), 3000);
  };

  if (count === 0) {
    return (
      <View
        style={[styles.hero, { height: sizes.heroHeight }]}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {/* Sin backdrop no hay carrusel: el texto llevaba el mismo
        padding que las diapositivas (content) o el título H!Play se
        cortaba por la izquierda en TV. */}
        <View style={[styles.content, styles.fallbackContent]}>
          <Text style={styles.kicker}>H!PLAY</Text>
          <Text style={styles.title}>H!Play</Text>
          <Text style={styles.overview}>
            Busca una película o serie, abre su ficha y mírala en latino con MovieMaster o
            UnLimPlay.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[styles.hero, { height: sizes.heroHeight }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <FlatList
        ref={listRef}
        data={slides}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(it) => it.type + '-' + it.id}
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / width);
          if (i !== index) {
            setIndex(i);
          }
        }}
        onScrollBeginDrag={pauseForTouch}
        renderItem={({ item }) => {
          const uri = backdropUrl(item.backdrop);
          return (
            <View style={{ width }}>
              <ImageBackground source={{ uri }} style={styles.backdrop} resizeMode="cover">
                <LinearGradient
                  colors={['transparent', 'rgba(11,11,18,0.55)', colors.bg]}
                  locations={[0.35, 0.7, 1]}
                  style={styles.gradient}>
                  <View style={styles.content}>
                    <Text style={styles.kicker}>TENDENCIA DE LA SEMANA</Text>
                    <Text style={styles.title} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <Text style={styles.meta}>
                      {[item.year, item.rating ? '★ ' + item.rating : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                    {item.overview ? (
                      <Text style={styles.overview} numberOfLines={3}>
                        {item.overview}
                      </Text>
                    ) : null}
                    <View style={styles.actions}>
                      <Pressable style={styles.playBtn} onPress={() => onPlay(item)}>
                        <View style={styles.btnContent}>
                          <Ionicons name="play" size={18} color={colors.white} />
                          <Text style={styles.playLabel}>Ver ahora</Text>
                        </View>
                      </Pressable>
                      <Pressable style={styles.infoBtn} onPress={() => onInfo(item)}>
                        <Text style={styles.infoLabel}>Más información</Text>
                      </Pressable>
                    </View>
                  </View>
                </LinearGradient>
              </ImageBackground>
            </View>
          );
        }}
      />
      {count > 1 ? (
        <View style={styles.controls}>
          <Pressable style={styles.arrow} onPress={goPrev} accessibilityLabel="Anterior destacado">
            <Text style={styles.arrowText}>‹</Text>
          </Pressable>
          <View style={styles.dots}>
            {slides.map((s, i) => (
              <Pressable
                key={s.type + '-' + s.id}
                style={styles.dotHit}
                onPress={() => goTo(i)}
                accessibilityLabel={'Ir al destacado ' + (i + 1)}>
                <View style={[styles.dot, i === index && styles.dotActive]} />
              </Pressable>
            ))}
          </View>
          <Pressable style={styles.arrow} onPress={goNext} accessibilityLabel="Siguiente destacado">
            <Text style={styles.arrowText}>›</Text>
          </Pressable>
          <Text style={styles.counter}>
            {index + 1} / {count}
          </Text>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  hero: {
    backgroundColor: colors.bg,
  },
  backdrop: {
    flex: 1,
  },
  gradient: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  content: {
    padding: spacing.lg,
    paddingBottom: 48,
  },
  fallbackContent: {
    flex: 1,
    justifyContent: 'center',
  },
  kicker: {
    color: colors.cyan,
    fontWeight: '800',
    letterSpacing: 2,
    fontSize: 12,
  },
  title: {
    color: colors.text,
    fontSize: 30,
    fontWeight: '900',
    marginTop: 4,
  },
  meta: {
    color: colors.text,
    marginTop: 4,
    fontWeight: '600',
  },
  overview: {
    color: colors.muted,
    marginTop: 6,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  playBtn: {
    backgroundColor: colors.red,
    borderRadius: 8,
    paddingHorizontal: 18,
    minHeight: 44,
    justifyContent: 'center',
  },
  btnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  playLabel: {
    color: colors.white,
    fontWeight: '800',
  },
  infoBtn: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: 8,
    paddingHorizontal: 18,
    minHeight: 44,
    justifyContent: 'center',
  },
  infoLabel: {
    color: colors.text,
    fontWeight: '700',
  },
  controls: {
    position: 'absolute',
    bottom: 8,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  arrow: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '800',
  },
  dots: {
    flexDirection: 'row',
    gap: 4,
  },
  dotHit: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  dotActive: {
    backgroundColor: colors.text,
    width: 22,
  },
  counter: {
    color: colors.muted,
    fontSize: 12,
    marginLeft: 6,
  },
});
