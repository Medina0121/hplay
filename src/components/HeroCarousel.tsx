// Carrusel infinito del hero: las 5 tendencias con backdrop.
// Avanza solo cada 6 s en celular y vuelve del último al primero
// sin salto. El usuario lo mueve con flechas y puntos; en el
// celular, con el dedo (FlatList con paging). Se pausa al
// interactuar y 3 s después vuelve a avanzar solo. Port de Hero.jsx
// del web app.
//
// TV (7 dic 2026): el héroe quedaba negro — los backdrops se
// pedían en tamaño "original" (varios MB) y el Mirati no terminaba
// de decodificarlos, y si la imagen fallaba no había ningún
// respaldo: la diapositiva quedaba vacía. Ahora el backdrop es
// w780, cada diapositiva tiene fallback (degradado + póster) si la
// imagen falla, y en TV NO hay avance automático: el temporizador
// re-renderizaba y recargaba imágenes cada 6 s en un TV box de
// 1 GB de RAM; en TV el carrusel se mueve con flechas y puntos.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { WebView } from 'react-native-webview';
import type { WebViewProps } from 'react-native-webview';
import type { TitleItem } from '../types';
import { colors, isTV, screenPad, sizes } from '../theme';
import { backdropUrl, IMG_W185, getVideos, posterUrl } from '../services/tmdb';
import { useApp } from '../state/AppProvider';
import { TvPressable } from './TvFocus';

// react-native-webview 14.0.1 declara `class WebView<P = undefined>`,
// así que en JSX las props colapsan a `never` (ver PlayerView).
// Mismo cast solo de tipos que en PlayerView.
const TypedWebView = WebView as unknown as {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- P={} es intencional: restaura WebViewProps
  new (props: WebViewProps): WebView<{}>;
};

interface Props {
  items: TitleItem[];
  onPlay: (item: TitleItem) => void;
  onInfo: (item: TitleItem) => void;
}

interface SlideProps {
  item: TitleItem;
  width: number;
  // ¿Es la diapositiva visible ahora? Solo la activa muestra su
  // tráiler (Fase 3): si las 5 lo cargaran a la vez, la TV se
  // quedaría sin memoria.
  active: boolean;
  onPlay: (item: TitleItem) => void;
  onInfo: (item: TitleItem) => void;
}

// Una diapositiva: título y sinopsis SIEMPRE se pintan, cargue o
// no la imagen. Si el backdrop falla (o no hay), el fondo es un
// degradado con el póster: nunca una banda negra vacía.
const HeroSlide = React.memo(({ item, width, active, onPlay, onInfo }: SlideProps): React.JSX.Element => {
  const [imgFailed, setImgFailed] = useState(false);
  const uri = backdropUrl(item.backdrop);
  // Respaldo con póster si el backdrop falla: en modo bajo datos
  // también va en w185 (ver MovieCard).
  const { settings } = useApp();
  const posterUri = posterUrl(item.poster, settings.lowData ? IMG_W185 : undefined);
  const showImage = uri !== '' && !imgFailed;

  // Tráiler del héroe en TV (Fase 3): cuando esta diapositiva es
  // la visible, se busca su tráiler y se reproduce SILENCIADO en
  // un WebView pequeño dentro del héroe (autoplay=1&mute=1,
  // sin controles, en bucle). Sin tráiler, backdrop como antes.
  // Con modo bajo datos NO hay autoplay: backdrop. El WebView va
  // con pointerEvents="none": no roba el foco del control remoto
  // ni tapa los botones (que quedan encima, en el degradado).
  // `playlist={key}` es necesario para que loop=1 funcione en el
  // embed de YouTube (documentado por YouTube: el bucle repite la
  // lista, y con un solo video la lista es él mismo).
  const [trailerKey, setTrailerKey] = useState<string | null>(null);
  useEffect(() => {
    if (!active || !isTV || settings.lowData) {
      return undefined;
    }
    let cancelled = false;
    getVideos(item.type, item.id)
      .then((trailer) => {
        if (!cancelled) {
          setTrailerKey(trailer ? trailer.key : null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTrailerKey(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [active, item.type, item.id, settings.lowData]);
  const showTrailer = active && isTV && !settings.lowData && trailerKey !== null;
  return (
    // Altura explícita: antes la diapositiva solo tenía ancho y el
    // hijo con flex:1 colapsaba a 0 en TV, así que el carrusel se
    // veía vacío (sin imagen ni texto) aunque las flechas
    // funcionaban. Con altura fija, el backdrop y el texto
    // siempre tienen dónde pintarse.
    <View style={{ width, height: sizes.heroHeight }}>
      <View style={styles.backdrop}>
        {showTrailer ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <TypedWebView
              source={{
                uri:
                  'https://www.youtube-nocookie.com/embed/' +
                  (trailerKey || '') +
                  '?autoplay=1&mute=1&controls=0&loop=1&playlist=' +
                  (trailerKey || ''),
              }}
              style={StyleSheet.absoluteFill}
              javaScriptEnabled
              domStorageEnabled
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              scrollEnabled={false}
            />
          </View>
        ) : showImage ? (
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
              <TvPressable style={styles.playBtn} onPress={() => onPlay(item)}>
                <View style={styles.btnContent}>
                  <Ionicons name="play" size={18} color={colors.white} />
                  <Text style={styles.playLabel}>Ver ahora</Text>
                </View>
              </TvPressable>
              <TvPressable style={styles.infoBtn} onPress={() => onInfo(item)}>
                <Text style={styles.infoLabel}>Más información</Text>
              </TvPressable>
            </View>
          </View>
        </LinearGradient>
      </View>
    </View>
  );
});

HeroSlide.displayName = 'HeroSlide';

export const HeroCarousel = React.memo(({ items, onPlay, onInfo }: Props): React.JSX.Element => {
  // Antes se exigía backdrop: los títulos sin backdrop (todo el
  // catálogo de ejemplo, y algunos de TMDB) quedaban fuera y el
  // carrusel salía vacío. Con póster basta: la diapositiva ya
  // tiene respaldo con degradado + póster si el backdrop falla.
  const slides = (items || []).filter((it) => it && (it.backdrop || it.poster)).slice(0, 5);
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
    ({ item, index: slideIndex }: { item: TitleItem; index: number }): React.JSX.Element => (
      <HeroSlide
        item={item}
        width={width}
        active={slideIndex === index}
        onPlay={onPlay}
        onInfo={onInfo}
      />
    ),
    [width, index, onPlay, onInfo],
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
            UnLimPlay o VidSrc.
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
          <TvPressable style={styles.arrow} onPress={goPrev} accessibilityLabel="Anterior destacado">
            <Text style={styles.arrowText}>‹</Text>
          </TvPressable>
          <View style={styles.dots}>
            {slides.map((s, i) => (
              <TvPressable
                key={s.type + '-' + s.id}
                style={styles.dotHit}
                onPress={() => goTo(i)}
                accessibilityLabel={'Ir al destacado ' + (i + 1)}>
                <View style={[styles.dot, i === index && styles.dotActive]} />
              </TvPressable>
            ))}
          </View>
          <TvPressable style={styles.arrow} onPress={goNext} accessibilityLabel="Siguiente destacado">
            <Text style={styles.arrowText}>›</Text>
          </TvPressable>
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
