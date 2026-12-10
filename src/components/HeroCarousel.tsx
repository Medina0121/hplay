// Carrusel infinito del hero: las 5 tendencias con backdrop.
// Avanza solo cada 6 s en celular y vuelve del último al primero
// sin salto. El usuario lo mueve con flechas y puntos; en el
// celular, con el dedo (FlatList con paging). Se pausa al
// interactuar y 3 s después vuelve a avanzar solo. Port de Hero.jsx
// del web app.
//
// FACADE (8 dic 2026, v1.5.0): el héroe ya NO monta ningún
// WebView de YouTube, ni en TV ni en celular. Antes la diapositiva
// activa reproducía el tráiler silenciado en un iframe: en TV
// probado por Toon salió el error 150 de YouTube ("Error de
// configuración del reproductor de video": el dueño del video no
// permite incrustarlo) encima de la ficha, y el iframe consume
// muchos recursos en un TV box de 1 GB de RAM. Ahora la
// diapositiva es solo backdrop (con su fallback degradado +
// póster) y el tráiler sigue accesible desde la ficha
// ("Ver tráiler", TrailerScreen, que también es facade: solo
// monta el reproductor al pulsar "Reproducir tráiler").

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  FlatList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import type { TitleItem } from '../types';
import { colors, gradientColors, isTV, screenPad, sizes } from '../theme';
import { backdropUrl, IMG_W185, posterUrl } from '../services/tmdb';
import { useApp } from '../state/AppProvider';
import { TvPressable } from './TvFocus';

interface Props {
  items: TitleItem[];
  onPlay: (item: TitleItem) => void;
  onInfo: (item: TitleItem) => void;
}

interface SlideProps {
  item: TitleItem;
  width: number;
  onPlay: (item: TitleItem) => void;
  onInfo: (item: TitleItem) => void;
}

// Una diapositiva: título y sinopsis SIEMPRE se pintan, cargue o
// no la imagen. Si el backdrop falla (o no hay), el fondo es un
// degradado con el póster: nunca una banda negra vacía. Sin
// tráiler incrustado: ver el comentario facade del encabezado.
const HeroSlide = React.memo(({ item, width, onPlay, onInfo }: SlideProps): React.JSX.Element => {
  const [imgFailed, setImgFailed] = useState(false);
  const uri = backdropUrl(item.backdrop);
  // Respaldo con póster si el backdrop falla: en modo bajo datos
  // también va en w185 (ver MovieCard).
  const { settings } = useApp();
  const posterUri = posterUrl(item.poster, settings.lowData ? IMG_W185 : undefined);
  const showImage = uri !== '' && !imgFailed;
  // Fundido entre diapositivas (Neón cine): cada diapositiva
  // entra con la opacidad animada al montarse.
  const [fade] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 300, useNativeDriver: true }).start();
  }, [fade]);

  return (
    // Altura explícita: antes la diapositiva solo tenía ancho y el
    // hijo con flex:1 colapsaba a 0 en TV, así que el carrusel se
    // veía vacío (sin imagen ni texto) aunque las flechas
    // funcionaban. Con altura fija, el backdrop y el texto
    // siempre tienen dónde pintarse.
    <Animated.View style={{ width, height: sizes.heroHeight, opacity: fade }}>
      <View style={styles.backdrop}>
        {showImage ? (
          <Image
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={0}
            recyclingKey={uri}
            onError={() => setImgFailed(true)}
          />
        ) : (
          <>
            <LinearGradient
              colors={[colors.redDark, '#1d1d28', colors.bg]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            {posterUri ? (
              <Image
                source={{ uri: posterUri }}
                style={styles.slidePoster}
                contentFit="cover"
                cachePolicy="memory-disk"
                transition={0}
                recyclingKey={posterUri}
              />
            ) : null}
          </>
        )}
        <LinearGradient
          colors={['transparent', 'rgba(11,11,18,0.55)', colors.bg]}
          locations={[0.35, 0.7, 1]}
          style={styles.gradient}>
          <View style={styles.content}>
            <Text style={styles.kicker}>TENDENCIA DE LA SEMANA</Text>
            <Text style={styles.title} numberOfLines={2}>
              {item.title}
            </Text>
            {/* Meta en píldoras pequeñas (Neón cine): año · ★
                rating · HD, en vez de una sola línea de texto. */}
            <View style={styles.metaRow}>
              {item.year ? (
                <View style={styles.metaPill}>
                  <Text style={styles.metaPillText}>{item.year}</Text>
                </View>
              ) : null}
              {item.rating ? (
                <View style={styles.metaPill}>
                  <Text style={styles.metaPillText}>★ {item.rating}</Text>
                </View>
              ) : null}
              <View style={[styles.metaPill, styles.metaPillHd]}>
                <Text style={[styles.metaPillText, styles.metaPillHdText]}>HD</Text>
              </View>
            </View>
            {item.overview ? (
              <Text style={styles.overview} numberOfLines={2}>
                {item.overview}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <TvPressable style={styles.playBtn} onPress={() => onPlay(item)}>
                <LinearGradient
                  colors={gradientColors}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.playGradient}>
                  <View style={styles.btnContent}>
                    <Ionicons name="play" size={18} color={colors.white} />
                    <Text style={styles.playLabel}>Ver ahora</Text>
                  </View>
                </LinearGradient>
              </TvPressable>
              <TvPressable style={styles.infoBtn} onPress={() => onInfo(item)}>
                <Text style={styles.infoLabel}>Más información</Text>
              </TvPressable>
            </View>
          </View>
        </LinearGradient>
      </View>
    </Animated.View>
  );
});

HeroSlide.displayName = 'HeroSlide';

export const HeroCarousel = React.memo(({ items, onPlay, onInfo }: Props): React.JSX.Element => {
  // Antes se exigía backdrop: los títulos sin backdrop (todo el
  // catálogo de ejemplo, y algunos de TMDB) quedaban fuera y el
  // carrusel salía vacío. Con póster basta: la diapositiva ya
  // tiene respaldo con degradado + póster si el backdrop falla.
  const slides = (items || []).filter((it) => it && (it.backdrop || it.poster)).slice(0, 5);
  const { settings } = useApp();
  // Precarga (quick win 5): cuando llega el catálogo, los 5
  // backdrops del héroe se bajan antes de que se vean, para que
  // la primera diapositiva no entre en blanco. En modo bajo
  // datos no se precarga nada (así lo promete Ajustes). Depende
  // de `items` (referencia estable del catálogo), no de `slides`
  // (se reconstruye en cada render).
  useEffect(() => {
    if (settings.lowData) {
      return;
    }
    const urls = (items || [])
      .filter((it) => it && (it.backdrop || it.poster))
      .slice(0, 5)
      .map((s) => backdropUrl(s.backdrop))
      .filter((u) => u !== '');
    if (urls.length > 0) {
      void Image.prefetch(urls, 'memory-disk');
    }
  }, [items, settings.lowData]);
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

  // Avance automático: solo en celular, con más de una diapositiva
  // y sin pausa. En TV está apagado (ver encabezado).
  useEffect(() => {
    if (isTV || count <= 1 || paused) {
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

  const renderSlide = useCallback(
    ({ item }: { item: TitleItem; index: number }): React.JSX.Element => (
      <HeroSlide item={item} width={width} onPlay={onPlay} onInfo={onInfo} />
    ),
    [width, onPlay, onInfo],
  );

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
            Busca una película o serie, abre su ficha y mírala en latino con MovieMaster,
            UnLimPlay, VideoAPI, VideoApp o VidRift.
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
        renderItem={renderSlide}
        getItemLayout={(_data, i) => ({ length: width, offset: width * i, index: i })}
        initialNumToRender={1}
        maxToRenderPerBatch={1}
        windowSize={3}
        // Si el ancho cambió tras medir el contenedor, scrollToIndex
        // puede fallar: caer a scrollToOffset en vez de quedarse en
        // la diapositiva anterior (o en blanco).
        onScrollToIndexFailed={(info) => {
          listRef.current?.scrollToOffset({ offset: info.index * width, animated: true });
        }}
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / width);
          if (i !== index) {
            setIndex(i);
          }
        }}
        onScrollBeginDrag={pauseForTouch}
      />
      {count > 1 ? (
        <View style={styles.controls}>
          {/* Flechas ‹ › solo en TV (Neón cine): en celular el
              gesto es el dedo. */}
          {isTV ? (
            <TvPressable style={styles.arrow} onPress={goPrev} accessibilityLabel="Anterior destacado">
              <Text style={styles.arrowText}>‹</Text>
            </TvPressable>
          ) : null}
          <View style={styles.dots}>
            {slides.map((s, i) => (
              <TvPressable
                key={s.type + '-' + s.id}
                style={styles.dotHit}
                onPress={() => goTo(i)}
                accessibilityLabel={'Ir al destacado ' + (i + 1)}>
                {i === index ? (
                  <LinearGradient
                    colors={gradientColors}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[styles.dot, styles.dotActive]}
                  />
                ) : (
                  <View style={styles.dot} />
                )}
              </TvPressable>
            ))}
          </View>
          {isTV ? (
            <TvPressable style={styles.arrow} onPress={goNext} accessibilityLabel="Siguiente destacado">
              <Text style={styles.arrowText}>›</Text>
            </TvPressable>
          ) : null}
          <Text style={styles.counter}>
            {index + 1} / {count}
          </Text>
        </View>
      ) : null}
    </View>
  );
});

HeroCarousel.displayName = 'HeroCarousel';

const styles = StyleSheet.create({
  hero: {
    backgroundColor: colors.bg,
    // Esquinas inferiores redondeadas (Neón cine, solo celular).
    borderBottomLeftRadius: isTV ? 0 : 24,
    borderBottomRightRadius: isTV ? 0 : 24,
    overflow: 'hidden',
  },
  backdrop: {
    flex: 1,
  },
  // Póster del respaldo cuando el backdrop no carga: a la derecha,
  // detrás del degradado del contenido (transparente arriba).
  slidePoster: {
    position: 'absolute',
    right: 32,
    top: 24,
    width: 120,
    aspectRatio: 2 / 3,
    borderRadius: 10,
  },
  gradient: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  content: {
    padding: screenPad,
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
    fontSize: isTV ? 30 : 32,
    fontWeight: '900',
    marginTop: 4,
  },
  // Meta en píldoras pequeñas (Neón cine).
  metaRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
  },
  metaPill: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  metaPillText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  metaPillHd: {
    borderWidth: 1,
    borderColor: colors.cyan,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  metaPillHdText: {
    color: colors.cyan,
    fontWeight: '800',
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
    borderRadius: 999,
    overflow: 'hidden',
    minHeight: 48,
    justifyContent: 'center',
    // Sombra (Neón cine, solo celular).
    ...(isTV
      ? null
      : {
          elevation: 4,
          shadowColor: '#000000',
          shadowOpacity: 0.3,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 2 },
        }),
  },
  playGradient: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    minHeight: 48,
  },
  btnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  playLabel: {
    color: colors.white,
    fontWeight: '800',
    fontSize: 16,
  },
  infoBtn: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    borderRadius: 999,
    paddingHorizontal: 18,
    minHeight: 48,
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
    // Puntos en píldora (Neón cine).
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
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
