// Pantalla de inicio: hero, Seguir viendo, Top 10, filas temáticas.
// Port de la sección home de App.jsx del web app.

import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { HistoryEntry, NextEpisodeInfo, TitleItem } from '../types';
import { colors, pct, screenPad, sizes, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { HeroCarousel } from '../components/HeroCarousel';
import { TvPressable } from '../components/TvFocus';
import { TitleRow } from '../components/TitleRow';
import { ErrorBox } from '../components/ErrorBox';
import { fmtTime, fmtDate } from '../services/history';
import { IMG_W185, getTvNextEpisode, posterUrl } from '../services/tmdb';
import { searchArchiveFilms } from '../services/archive';
import type { ArchiveFilm } from '../services/archive';
import { needsPinToSwitchProfile, setPendingPinAction } from '../services/pinGate';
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

export const HomeScreen = (): React.JSX.Element => {
  const navigation = useNavigation<Nav>();
  const {
    keyReady,
    settings,
    history,
    myList,
    catalog,
    catalogLoading,
    catalogError,
    notice,
    loadCatalog,
    profiles,
    activeProfile,
    switchProfile,
  } = useApp();

  // Próximos estrenos (Fase 2, v1.4.0): series de Mi Lista +
  // Historial del perfil activo (únicas, máx. 8). Se revisa al
  // abrir Inicio; sin notificaciones push (no hay backend). Cada
  // consulta tiene su propio catch: si TMDB falla en una serie,
  // las demás igual se muestran y el resto de Inicio no se bloquea.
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
        lang: settings.lang,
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

  // Cambiar de perfil niño a adulto exige PIN (Fase 3). Entre
  // adultos o de adulto a niño, cambio directo.
  const handleProfilePress = useCallback(
    (profileId: string): void => {
      const target = profiles.find((p) => p.id === profileId);
      if (!target) {
        return;
      }
      if (needsPinToSwitchProfile(activeProfile?.isKid ?? false, target.isKid)) {
        setPendingPinAction(() => {
          void switchProfile(profileId);
        });
        navigation.navigate('Pin', {
          label:
            'Para cambiar al perfil de ' +
            target.name +
            ', un adulto debe escribir el PIN.',
        });
        return;
      }
      void switchProfile(profileId);
    },
    [profiles, activeProfile, switchProfile, navigation],
  );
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

  return (
    <ScrollView style={styles.container}>
      {/* Selector de perfil (v1.4.0, Fase 1): fila pequeña de chips
      arriba del todo; tocar uno cambia el perfil activo (y con él
      su historial, Mi Lista y ajustes). No toca las filas de abajo. */}
      {profiles.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.profileRow}>
          {profiles.map((p) => {
            const isActive = activeProfile?.id === p.id;
            return (
              <TvPressable
                key={p.id}
                style={[styles.profileChip, isActive && styles.profileChipActive]}
                onPress={() => handleProfilePress(p.id)}
                accessibilityLabel={'Cambiar al perfil ' + p.name}>
                <Text style={styles.profileChipEmoji}>{p.emoji}</Text>
                <Text
                  style={[styles.profileChipLabel, isActive && styles.profileChipLabelActive]}
                  numberOfLines={1}>
                  {p.name}
                  {isActive ? ' ✓' : ''}
                </Text>
              </TvPressable>
            );
          })}
        </ScrollView>
      ) : null}

      {!keyReady ? (
        <View style={styles.setupCard}>
          <Text style={styles.setupTitle}>Conecta tu catálogo de TMDB</Text>
          <Text style={styles.setupText}>
            Sin llave, la app muestra un catálogo pequeño de ejemplo. Con tu llave de TMDB ves
            tendencias, estrenos, búsqueda y fichas completas.
          </Text>
          <Text style={styles.setupText}>
            Tu llave se guarda solo en este dispositivo (SecureStore). Nunca se sube a ningún
            servidor.
          </Text>
          <TvPressable style={styles.setupBtn} onPress={() => navigation.navigate('Settings')}>
            <Text style={styles.setupBtnLabel}>Poner mi llave de TMDB</Text>
          </TvPressable>
        </View>
      ) : null}

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      {catalogError ? (
        <ErrorBox
          title="No se pudo cargar el catálogo"
          message={catalogError}
          onRetry={loadCatalog}
          onOpenSettings={() => navigation.navigate('Settings')}
        />
      ) : null}

      {catalogLoading && catalog.trending.length === 0 ? (
        <Text style={styles.loading}>Cargando H!Play…</Text>
      ) : (
        <>
          <HeroCarousel
            items={catalog.trending}
            onPlay={heroPlay}
            onInfo={goToDetail}
          />

          {/* Qué vemos esta noche (Fase 2): entrada a la pantalla
          que propone qué ver, con las opciones del perfil activo. */}
          <TvPressable
            style={styles.tonightCard}
            onPress={() => navigation.navigate('Tonight')}
            accessibilityLabel="Qué vemos esta noche">
            <Ionicons name="moon" size={24} color={colors.cyan} />
            <View style={styles.tonightText}>
              <Text style={styles.tonightTitle}>Qué vemos esta noche</Text>
              <Text style={styles.tonightSub}>
                Te proponemos unas opciones y elegimos una al azar.
              </Text>
            </View>
            <Text style={styles.tonightArrow}>›</Text>
          </TvPressable>

          {archiveFilms.length > 0 ? (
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
                  <TvPressable
                    style={styles.archiveCard}
                    onPress={() =>
                      navigation.navigate('ArchivePlayer', {
                        identifier: f.identifier,
                        title: f.title,
                      })
                    }
                    accessibilityLabel={'Ver ' + f.title + ' en Cine libre'}>
                    <Text style={styles.archiveKicker}>CINE LIBRE</Text>
                    <Text style={styles.archiveTitle} numberOfLines={3}>
                      {f.title}
                    </Text>
                    <Text style={styles.archiveMeta}>
                      {f.year ? f.year + ' · ' : ''}Ver gratis ▶
                    </Text>
                  </TvPressable>
                )}
              />
            </View>
          ) : null}

          {history.length > 0 ? (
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
                        <View style={[styles.progressFill, { width: pct(percent) }]} />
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
          ) : null}

          <TitleRow
            title="Top 10 en películas hoy"
            subtitle="Las 10 películas más vistas de la semana en TMDB."
            items={catalog.top10}
            onSelect={goToDetail}
            showRank
          />
          <TitleRow title="Tendencias" items={catalog.trending} onSelect={goToDetail} />
          {catalog.becauseRow ? (
            <TitleRow
              title={catalog.becauseRow.title}
              subtitle="Te gustó ese título: estos se le parecen y te pueden gustar."
              items={catalog.becauseRow.items}
              onSelect={goToDetail}
            />
          ) : history.length === 0 ? (
            <Text style={styles.hint}>
              Consejo: reproduce algo y aquí aparecerá una fila “Porque viste…” con títulos parecidos.
            </Text>
          ) : null}
          {upcoming.length > 0 ? (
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
                    <TvPressable style={styles.historyCard} onPress={() => goToDetail(u.item)}>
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
          ) : null}
          <TitleRow
            title="Ver en familia"
            subtitle="Para ver juntos: familia y animación, ordenadas por popularidad."
            items={catalog.familyRow}
            onSelect={goToDetail}
            emptyText="Aún no cargan las de familia."
          />
          <TitleRow
            title="Acción sin pausa"
            subtitle="Persecuciones, peleas y explosiones: lo más popular de acción."
            items={catalog.actionRow}
            onSelect={goToDetail}
            emptyText="Aún no cargan las de acción."
          />
          <TitleRow
            title="Comedias para reír"
            subtitle="Para pasar el rato: las comedias más populares del momento."
            items={catalog.comedyRow}
            onSelect={goToDetail}
            emptyText="Aún no cargan las comedias."
          />
          <TitleRow title="Películas populares" items={catalog.popularMovies} onSelect={goToDetail} />
          <TitleRow title="Mejor valoradas" items={catalog.topRated} onSelect={goToDetail} />
          <TitleRow title="Series populares" items={catalog.popularTv} onSelect={goToDetail} />

          <TvPressable style={styles.settingsRow} onPress={() => navigation.navigate('Settings')}>
            <View style={styles.settingsRowContent}>
              <Ionicons name="settings" size={20} color={colors.text} />
              <Text style={styles.settingsLabel}>Ajustes y llave de TMDB</Text>
            </View>
          </TvPressable>
          <Text style={styles.footer}>
            H!Play — proyecto personal. Catálogo e imágenes de TMDB. Reproductores: MovieMaster,
            UnLimPlay y VidSrc.
          </Text>
          <View style={{ height: 24 }} />
        </>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  profileRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: screenPad,
    paddingTop: spacing.md,
  },
  profileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 14,
    minHeight: 40,
  },
  profileChipActive: {
    borderColor: colors.cyan,
    backgroundColor: '#1a2b33',
  },
  profileChipEmoji: {
    fontSize: 16,
  },
  profileChipLabel: {
    color: colors.muted,
    fontWeight: '700',
  },
  profileChipLabelActive: {
    color: colors.text,
    fontWeight: '800',
  },
  setupCard: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: spacing.lg,
    margin: screenPad,
  },
  setupTitle: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 18,
  },
  setupText: {
    color: colors.muted,
    marginTop: 6,
    lineHeight: 20,
  },
  setupBtn: {
    backgroundColor: colors.red,
    borderRadius: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  setupBtnLabel: {
    color: colors.white,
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
  loading: {
    color: colors.muted,
    padding: spacing.lg,
  },
  section: {
    marginTop: spacing.lg,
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.lg,
    marginHorizontal: screenPad,
    marginTop: spacing.lg,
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
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 12,
    minHeight: 150,
    justifyContent: 'space-between',
  },
  archiveKicker: {
    color: colors.cyan,
    fontWeight: '800',
    letterSpacing: 2,
    fontSize: 11,
  },
  archiveTitle: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 15,
    lineHeight: 20,
    marginTop: 6,
  },
  archiveMeta: {
    color: colors.muted,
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
    borderRadius: 10,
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
    fontWeight: '700',
    marginTop: 6,
    minHeight: 40,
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
    backgroundColor: colors.red,
  },
  historyMeta: {
    color: colors.muted,
    fontSize: sizes.smallFont,
    marginTop: 4,
  },
  settingsRow: {
    margin: screenPad,
    marginTop: 24,
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsRowContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  settingsLabel: {
    color: colors.text,
    fontWeight: '700',
  },
  footer: {
    color: colors.muted,
    fontSize: sizes.smallFont,
    textAlign: 'center',
    paddingHorizontal: screenPad,
  },
});
