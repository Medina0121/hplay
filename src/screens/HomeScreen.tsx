// Pantalla de inicio: hero, Seguir viendo, Top 10, filas temáticas.
// Port de la sección home de App.jsx del web app.

import React, { useCallback } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { HistoryEntry, TitleItem } from '../types';
import { colors, pct, screenPad, sizes, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { HeroCarousel } from '../components/HeroCarousel';
import { TvPressable } from '../components/TvFocus';
import { TitleRow } from '../components/TitleRow';
import { ErrorBox } from '../components/ErrorBox';
import { fmtTime, fmtDate } from '../services/history';
import { posterUrl } from '../services/tmdb';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export const HomeScreen = (): React.JSX.Element => {
  const navigation = useNavigation<Nav>();
  const {
    keyReady,
    settings,
    history,
    catalog,
    catalogLoading,
    catalogError,
    notice,
    loadCatalog,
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
        lang: settings.lang,
        resumePosition,
      });
    },
    [navigation, settings],
  );

  // Callbacks estables para el héroe: sin useCallback, HeroSlide
  // (memo) re-renderizaría en cada cambio del catálogo.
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
                  const uri = posterUrl(h.poster);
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
