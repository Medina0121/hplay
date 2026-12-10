// Pantalla de inicio: hero, Seguir viendo, Top 10, filas temáticas.
// Port de la sección home de App.jsx del web app.
//
// Quick win 2: el contenido es una FlatList vertical (cada
// sección es un ítem) en vez de un ScrollView con todo montado a
// la vez: las filas fuera de pantalla se desmontan. Las FlatList
// horizontales de dentro ya virtualizan en horizontal.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { HistoryEntry, MyListEntry, NextEpisodeInfo, TitleItem } from '../types';
import { colors, gradientColors, pct, screenPad, sectionGap, sizes, spacing, violetGradientColors } from '../theme';
import { useApp } from '../state/AppProvider';
import { HeroCarousel } from '../components/HeroCarousel';
import { TvPressable } from '../components/TvFocus';
import { TitleRow } from '../components/TitleRow';
import { ErrorBox } from '../components/ErrorBox';
import { Skeleton } from '../components/MovieCard';
import { fmtTime, fmtDate } from '../services/history';
import { IMG_W185, getTvNextEpisode, posterUrl } from '../services/tmdb';
import { searchArchiveFilms } from '../services/archive';
import type { ArchiveFilm } from '../services/archive';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

// Fecha corta en es-MX: "15 dic 2026".
const fmtShortDate = (iso: string): string => {
  const d = new Date(iso + 'T00:00:00');
  if (Number.isNaN(d.getTime())) {
    return iso;
  }
  return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
};

interface UpcomingItem {
  item: TitleItem;
  next: NextEpisodeInfo;
}

// Próximos estrenos (Fase 2, v1.4.0) aislados en su propio
// componente memoizado (quick win 8): antes el efecto vivía en
// HomeScreen y dependía de `history`/`myList`, así que cada
// cambio de historial (cada vez que se guarda el minuto al
// reproducir) re-pintaba Inicio entero. Ahora solo se re-renderiza
// esta fila cuando cambian Mi Lista o el historial.
const UpcomingRow = React.memo(({
  myList,
  history,
  onSelect,
}: {
  myList: MyListEntry[];
  history: HistoryEntry[];
  onSelect: (item: TitleItem) => void;
}): React.JSX.Element | null => {
  const { settings } = useApp();
  const [upcoming, setUpcoming] = useState<UpcomingItem[]>([]);
  useEffect(() => {
    let cancelled = false;
    const load = async (): Promise<void> => {
      const seen = new Set<string>();
      const series: TitleItem[] = [];
      const pushSeries = (item: TitleItem): void => {
        const key = item.type + '-' + item.id;
        if (item.type === 'tv' && !seen.has(key)) {
          seen.add(key);
          series.push(item);
        }
      };
      myList.forEach((e) =>
        pushSeries({
          id: e.id,
          type: e.type,
          title: e.title,
          year: e.year,
          rating: null,
          poster: e.poster,
          backdrop: null,
          overview: '',
        }),
      );
      history.forEach((h) =>
        pushSeries({
          id: h.id,
          type: h.type,
          title: h.title,
          year: '',
          rating: null,
          poster: h.poster,
          backdrop: null,
          overview: '',
        }),
      );
      const results = await Promise.all(
        series.slice(0, 8).map(async (item): Promise<UpcomingItem | null> => {
          try {
            const res = await getTvNextEpisode(item.id);
            return res.next ? { item: { ...item, title: res.name }, next: res.next } : null;
          } catch {
            return null;
          }
        }),
      );
      if (!cancelled) {
        setUpcoming(results.filter((r): r is UpcomingItem => r !== null));
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [myList, history]);

  if (upcoming.length === 0) {
    return null;
  }
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>Próximos estrenos</Text>
      <Text style={styles.upcomingSub}>
        Nuevos episodios de tus series. Se revisa al abrir la app.
      </Text>
      <FlatList
        data={upcoming}
        horizontal
        showsHorizontalScrollIndicator={false}
        removeClippedSubviews
        maxToRenderPerBatch={4}
        windowSize={5}
        initialNumToRender={4}
        keyExtractor={(u) => 'tv-' + u.item.id}
        renderItem={({ item: u }) => {
          const uri = posterUrl(u.item.poster, settings.lowData ? IMG_W185 : undefined);
          return (
            <TvPressable style={styles.historyCard} onPress={() => onSelect(u.item)}>
              {uri ? (
                <Image
                  source={{ uri }}
                  style={styles.historyPoster}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={0}
                  recyclingKey={uri}
                />
              ) : (
                <View style={[styles.historyPoster, styles.noPoster]}>
                  <Text style={styles.noPosterText}>{u.item.title}</Text>
                </View>
              )}
              <Text style={styles.historyTitle} numberOfLines={2}>
                {u.item.title}
              </Text>
              <Text style={styles.upcomingMeta} numberOfLines={1}>
                {'T' + u.next.season_number + ' E' + u.next.episode_number + ' · ' + fmtShortDate(u.next.air_date)}
              </Text>
              {u.next.name ? (
                <Text style={styles.upcomingEp} numberOfLines={1}>
                  {u.next.name}
                </Text>
              ) : null}
            </TvPressable>
          );
        }}
      />
    </View>
  );
});

UpcomingRow.displayName = 'UpcomingRow';

// Esqueletos de carga (quick win 7): héroe + filas en gris con
// pulso, en vez del texto "Cargando H!Play…".
const HomeSkeleton = (): React.JSX.Element => (
  <View style={styles.container}>
    <Skeleton width="100%" height={sizes.heroHeight} radius={0} />
    <View style={styles.skeletonSection}>
      <Skeleton width={220} height={22} />
      <View style={styles.skeletonRow}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={styles.skeletonCard}>
            <Skeleton width={122} height={183} radius={sizes.cardRadius} />
            <Skeleton width={90} height={12} />
          </View>
        ))}
      </View>
    </View>
    <View style={styles.skeletonSection}>
      <Skeleton width={180} height={22} />
      <View style={styles.skeletonRow}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={styles.skeletonCard}>
            <Skeleton width={122} height={183} radius={sizes.cardRadius} />
            <Skeleton width={90} height={12} />
          </View>
        ))}
      </View>
    </View>
  </View>
);

interface Section {
  key: string;
  el: React.JSX.Element;
}

export const HomeScreen = (): React.JSX.Element => {
  const navigation = useNavigation<Nav>();
  const {
    settings,
    history,
    myList,
    catalog,
    catalogLoading,
    catalogError,
    notice,
    loadCatalog,
    activeProfile,
  } = useApp();

  const goToDetail = useCallback(
    (item: TitleItem): void => {
      navigation.navigate('Detail', { type: item.type, id: item.id, title: item.title });
    },
    [navigation],
  );

  const playItem = useCallback(
    (item: TitleItem, season: number, episode: number, resumePosition = 0): void => {
      navigation.navigate('Player', {
        item,
        season,
        episode,
        service: settings.service,
        lang: settings.audioPref || settings.lang,
        resumePosition,
      });
    },
    [navigation, settings],
  );

  // Cine libre (Fase 3): películas clásicas de Archive.org. Si
  // falla la carga, la fila no se muestra (no bloquea Inicio).
  const [archiveFilms, setArchiveFilms] = useState<ArchiveFilm[]>([]);
  useEffect(() => {
    let cancelled = false;
    searchArchiveFilms()
      .then((films) => {
        if (!cancelled) {
          setArchiveFilms(films);
        }
      })
      .catch(() => {
        // Sin Cine libre por ahora: la fila no se muestra.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Cambiar de perfil se hace desde Ajustes → Perfiles (el chip
  // de la cabecera lleva ahí). Antes era una fila de chips aquí.
  const heroPlay = useCallback(
    (item: TitleItem): void => {
      playItem(item, 1, 1);
    },
    [playItem],
  );

  const resume = useCallback(
    (h: HistoryEntry): void => {
      playItem(
        { id: h.id, type: h.type, title: h.title, poster: h.poster, year: '', rating: null, backdrop: null, overview: '' },
        h.season,
        h.episode,
        h.position,
      );
    },
    [playItem],
  );

  // Secciones de Inicio: cada una es un ítem de la FlatList
  // vertical (quick win 2). Se reconstruyen solo cuando cambia
  // algo de lo que dependen; las filas (TitleRow, memo) no se
  // re-renderizan si sus títulos no cambiaron.
  const sections = useMemo((): Section[] => {
    const list: Section[] = [];
    // Cabecera nueva (Neón cine): logo en degradado a la
    // izquierda + chip del perfil activo a la derecha, que abre
    // Ajustes → Perfiles. La fila de chips de perfil se quitó.
    list.push({
      key: 'header',
      el: (
        <View style={styles.header}>
          <LinearGradient
            colors={gradientColors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.logoPill}>
            <Text style={styles.logoText}>H!Play</Text>
          </LinearGradient>
          {activeProfile ? (
            <TvPressable
              style={styles.profileChip}
              onPress={() => navigation.navigate('Settings')}
              accessibilityLabel="Perfil activo, ir a Ajustes">
              <Text style={styles.profileChipEmoji}>{activeProfile.emoji}</Text>
              <Text style={styles.profileChipLabel} numberOfLines={1}>
                {activeProfile.name}
              </Text>
            </TvPressable>
          ) : null}
        </View>
      ),
    });
    if (notice) {
      list.push({ key: 'notice', el: <Text style={styles.notice}>{notice}</Text> });
    }
    if (catalogError) {
      list.push({
        key: 'catalog-error',
        el: (
          <ErrorBox
            title="No se pudo cargar el catálogo"
            message={catalogError}
            onRetry={loadCatalog}
            onOpenSettings={() => navigation.navigate('Settings')}
          />
        ),
      });
    }
    list.push({
      key: 'hero',
      el: <HeroCarousel items={catalog.trending} onPlay={heroPlay} onInfo={goToDetail} />,
    });
    list.push({
      key: 'tonight',
      el: (
        // Tarjeta con borde degradado fino (Neón cine, violeta →
        // rosa) e icono luna en violeta, en vez de tarjeta gris
        // con borde plano.
        <TvPressable
          style={styles.tonightCard}
          onPress={() => navigation.navigate('Tonight')}
          accessibilityLabel="Qué vemos esta noche">
          <LinearGradient
            colors={violetGradientColors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.tonightBorder}>
            <View style={styles.tonightInner}>
              <Ionicons name="moon" size={24} color={colors.violet} />
              <View style={styles.tonightText}>
                <Text style={styles.tonightTitle}>Qué vemos esta noche</Text>
                <Text style={styles.tonightSub}>
                  Te proponemos unas opciones y elegimos una al azar.
                </Text>
              </View>
              <Text style={styles.tonightArrow}>›</Text>
            </View>
          </LinearGradient>
        </TvPressable>
      ),
    });
    if (archiveFilms.length > 0) {
      list.push({
        key: 'archive',
        el: (
          <View style={styles.section}>
            <Text style={styles.heading}>Cine libre</Text>
            <Text style={styles.upcomingSub}>
              Películas clásicas de dominio público de Archive.org. No son estrenos y hay poco
              en español.
            </Text>
            <FlatList
              data={archiveFilms}
              horizontal
              showsHorizontalScrollIndicator={false}
              removeClippedSubviews
              maxToRenderPerBatch={4}
              windowSize={5}
              initialNumToRender={4}
              keyExtractor={(f) => 'archive-' + f.identifier}
              renderItem={({ item: f }) => (
                // Cine libre con portada en degradado violeta
                // (Neón cine): Archive.org no trae miniatura, así
                // que la tarjeta es degradado + icono + título +
                // año, del mismo tamaño que las de historial.
                <TvPressable
                  style={styles.archiveCard}
                  onPress={() =>
                    navigation.navigate('ArchivePlayer', {
                      identifier: f.identifier,
                      title: f.title,
                    })
                  }
                  accessibilityLabel={'Ver ' + f.title + ' en Cine libre'}>
                  <LinearGradient
                    colors={violetGradientColors}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.archiveGradient}>
                    <Ionicons name="film" size={28} color={colors.white} />
                    <Text style={styles.archiveTitle} numberOfLines={3}>
                      {f.title}
                    </Text>
                    <Text style={styles.archiveMeta}>
                      {f.year ? f.year + ' · ' : ''}Ver gratis ▶
                    </Text>
                  </LinearGradient>
                </TvPressable>
              )}
            />
          </View>
        ),
      });
    }
    if (history.length > 0) {
      list.push({
        key: 'history',
        el: (
          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <Text style={styles.heading}>Seguir viendo</Text>
              <Pressable onPress={() => navigation.navigate('History')}>
                <Text style={styles.link}>Ver todo ›</Text>
              </Pressable>
            </View>
            <FlatList
              data={history.slice(0, 10)}
              horizontal
              showsHorizontalScrollIndicator={false}
              removeClippedSubviews
              maxToRenderPerBatch={4}
              windowSize={5}
              initialNumToRender={4}
              keyExtractor={(h) => h.type + '-' + h.id + '-' + h.season + 'x' + h.episode}
              renderItem={({ item: h }) => {
                const percent =
                  h.duration > 0 ? Math.min(100, Math.round((h.position / h.duration) * 100)) : 0;
                const uri = posterUrl(h.poster, settings.lowData ? IMG_W185 : undefined);
                return (
                  <TvPressable style={styles.historyCard} onPress={() => resume(h)}>
                    {uri ? (
                      <Image
                        source={{ uri }}
                        style={styles.historyPoster}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                        transition={0}
                        recyclingKey={uri}
                      />
                    ) : (
                      <View style={[styles.historyPoster, styles.noPoster]}>
                        <Text style={styles.noPosterText}>{h.title}</Text>
                      </View>
                    )}
                    <Text style={styles.historyTitle} numberOfLines={2}>
                      {h.title}
                    </Text>
                    <View style={styles.progressBar}>
                      {/* Barra de progreso con degradado rojo →
                          naranja (Neón cine), en vez de rojo plano. */}
                      <LinearGradient
                        colors={[colors.red, colors.orange]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={[styles.progressFill, { width: pct(percent) }]}
                      />
                    </View>
                    <Text style={styles.historyMeta} numberOfLines={1}>
                      {h.duration > 0
                        ? 'Vas en ' +
                          fmtTime(h.position) +
                          ' · te faltan ' +
                          fmtTime(h.duration - h.position)
                        : fmtDate(h.lastWatched)}
                    </Text>
                  </TvPressable>
                );
              }}
            />
          </View>
        ),
      });
    }
    list.push({
      key: 'top10',
      el: (
        <TitleRow
          title="Top 10 en películas hoy"
          subtitle="Las 10 películas más vistas de la semana en TMDB."
          items={catalog.top10}
          onSelect={goToDetail}
          showRank
        />
      ),
    });
    list.push({
      key: 'trending',
      el: <TitleRow title="Tendencias" items={catalog.trending} onSelect={goToDetail} />,
    });
    if (catalog.becauseRow) {
      list.push({
        key: 'because',
        el: (
          <TitleRow
            title={catalog.becauseRow.title}
            subtitle="Te gustó ese título: estos se le parecen y te pueden gustar."
            items={catalog.becauseRow.items}
            onSelect={goToDetail}
          />
        ),
      });
    } else if (history.length === 0) {
      list.push({
        key: 'because-hint',
        el: (
          <Text style={styles.hint}>
            Consejo: reproduce algo y aquí aparecerá una fila “Porque viste…” con títulos parecidos.
          </Text>
        ),
      });
    }
    list.push({
      key: 'upcoming',
      el: <UpcomingRow myList={myList} history={history} onSelect={goToDetail} />,
    });
    list.push({
      key: 'family',
      el: (
        <TitleRow
          title="Ver en familia"
          subtitle="Para ver juntos: familia y animación, ordenadas por popularidad."
          items={catalog.familyRow}
          onSelect={goToDetail}
          emptyText="Aún no cargan las de familia."
        />
      ),
    });
    list.push({
      key: 'action',
      el: (
        <TitleRow
          title="Acción sin pausa"
          subtitle="Persecuciones, peleas y explosiones: lo más popular de acción."
          items={catalog.actionRow}
          onSelect={goToDetail}
          emptyText="Aún no cargan las de acción."
        />
      ),
    });
    list.push({
      key: 'comedy',
      el: (
        <TitleRow
          title="Comedias para reír"
          subtitle="Para pasar el rato: las comedias más populares del momento."
          items={catalog.comedyRow}
          onSelect={goToDetail}
          emptyText="Aún no cargan las comedias."
        />
      ),
    });
    list.push({
      key: 'popular',
      el: (
        <TitleRow
          title="Películas populares"
          items={catalog.popularMovies}
          onSelect={goToDetail}
          onSeeAll={() => navigation.navigate('Tabs', { screen: 'Movies' })}
        />
      ),
    });
    list.push({
      key: 'toprated',
      el: <TitleRow title="Mejor valoradas" items={catalog.topRated} onSelect={goToDetail} />,
    });
    list.push({
      key: 'populartv',
      el: (
        <TitleRow
          title="Series populares"
          items={catalog.popularTv}
          onSelect={goToDetail}
          onSeeAll={() => navigation.navigate('Tabs', { screen: 'Series' })}
        />
      ),
    });
    // La fila "Ajustes" se quitó de Inicio (Neón cine): ya está
    // en la barra lateral de TV y se llega desde el chip de
    // perfil de la cabecera.
    list.push({
      key: 'footer',
      el: <Text style={styles.footer}>H!Play · Catálogo de TMDB</Text>,
    });
    return list;
  }, [
    activeProfile,
    notice,
    catalogError,
    loadCatalog,
    navigation,
    catalog,
    heroPlay,
    goToDetail,
    archiveFilms,
    history,
    myList,
    settings,
    resume,
  ]);

  // v1.6.0: la tarjeta "Conecta tu catálogo de TMDB" se quitó
  // junto con la entrada de llave en Ajustes: la app ya trae llave
  // incluida en la build y ya no hay forma de poner una manual.
  // Sin llave, la app muestra el catálogo pequeño de ejemplo.
  if (catalogLoading && catalog.trending.length === 0) {
    return <HomeSkeleton />;
  }

  return (
    <FlatList
      style={styles.container}
      data={sections}
      keyExtractor={(s) => s.key}
      renderItem={({ item }) => item.el}
      removeClippedSubviews
      maxToRenderPerBatch={4}
      windowSize={5}
      initialNumToRender={4}
      contentContainerStyle={styles.content}
    />
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingBottom: 24,
  },
  // Cabecera (Neón cine): logo en degradado + chip del perfil
  // activo que abre Ajustes → Perfiles.
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: screenPad,
    paddingTop: spacing.md,
  },
  logoPill: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  logoText: {
    color: colors.white,
    fontSize: 18,
    fontWeight: '900',
  },
  profileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 14,
    minHeight: 40,
  },
  profileChipEmoji: {
    fontSize: 16,
  },
  profileChipLabel: {
    color: colors.text,
    fontWeight: '800',
  },
  notice: {
    backgroundColor: '#2a2a10',
    borderWidth: 1,
    borderColor: '#6b6b1e',
    borderRadius: 10,
    padding: 12,
    marginHorizontal: screenPad,
    marginTop: spacing.lg,
    color: colors.text,
  },
  skeletonSection: {
    marginTop: spacing.lg,
    paddingHorizontal: screenPad,
    gap: 10,
  },
  skeletonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  skeletonCard: {
    gap: 8,
  },
  section: {
    marginTop: sectionGap,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: screenPad,
  },
  heading: {
    color: colors.text,
    fontSize: sizes.titleFont,
    fontWeight: '800',
  },
  link: {
    color: colors.cyan,
    fontWeight: '700',
  },
  hint: {
    color: colors.muted,
    paddingHorizontal: screenPad,
    marginTop: spacing.lg,
  },
  tonightCard: {
    marginHorizontal: screenPad,
    marginTop: sectionGap,
    borderRadius: 14,
    overflow: 'hidden',
  },
  // Borde degradado fino (violeta → rosa): el degradado es el
  // fondo del envoltorio y la tarjeta interior deja ver 1.5 px.
  tonightBorder: {
    padding: 1.5,
    borderRadius: 14,
  },
  tonightInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.bgSoft,
    borderRadius: 13,
    padding: spacing.lg,
  },
  tonightText: {
    flex: 1,
  },
  tonightTitle: {
    color: colors.text,
    fontSize: sizes.titleFont,
    fontWeight: '800',
  },
  tonightSub: {
    color: colors.muted,
    marginTop: 2,
  },
  tonightArrow: {
    color: colors.cyan,
    fontSize: 28,
    fontWeight: '800',
  },
  upcomingSub: {
    color: colors.muted,
    fontSize: sizes.smallFont,
    paddingHorizontal: screenPad,
    marginBottom: spacing.sm,
  },
  upcomingMeta: {
    color: colors.cyan,
    fontSize: sizes.smallFont,
    fontWeight: '700',
    marginTop: 4,
  },
  upcomingEp: {
    color: colors.muted,
    fontSize: sizes.smallFont,
    marginTop: 2,
  },
  archiveCard: {
    width: 150,
    marginLeft: screenPad,
    marginTop: 8,
    borderRadius: 14,
    overflow: 'hidden',
    minHeight: 150,
  },
  archiveGradient: {
    flex: 1,
    padding: 12,
    justifyContent: 'space-between',
    gap: 6,
  },
  archiveTitle: {
    color: colors.white,
    fontWeight: '800',
    fontSize: 15,
    lineHeight: 20,
    marginTop: 6,
  },
  archiveMeta: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: sizes.smallFont,
    marginTop: 8,
  },
  historyCard: {
    width: 150,
    marginLeft: screenPad,
    marginTop: 8,
  },
  historyPoster: {
    width: '100%',
    aspectRatio: 2 / 3,
    borderRadius: sizes.cardRadius,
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
  historyTitle: {
    color: colors.text,
    fontSize: sizes.cardTitleFont,
    fontWeight: '700',
    lineHeight: 17,
    marginTop: 6,
    minHeight: 34,
  },
  progressBar: {
    height: 4,
    backgroundColor: colors.border,
    borderRadius: 2,
    marginTop: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
  historyMeta: {
    color: colors.muted,
    fontSize: sizes.smallFont,
    marginTop: 4,
  },
  footer: {
    color: colors.muted,
    fontSize: sizes.smallFont,
    textAlign: 'center',
    paddingHorizontal: screenPad,
  },
});
