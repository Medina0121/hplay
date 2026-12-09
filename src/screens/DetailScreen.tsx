// Pantalla de detalle: ficha completa con su fondo a PÁGINA
// COMPLETA estilo Cuevana (backdrop + degradados), reparto,
// géneros, temporadas/episodios, servicio/idioma, Reproducir,
// Mi Lista, compartir y Relacionados. Port de DetailView.jsx.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import type { EpisodeInfo, FullDetail, TitleItem } from '../types';
import { colors, isTV, screenPad, sizes, spacing, tvSafeBottom, tvSafeTop } from '../theme';
import { useApp } from '../state/AppProvider';
import { EpisodePicker, WatchControls } from '../components/WatchControls';
import { TvPressable } from '../components/TvFocus';
import { PlayerView } from '../components/PlayerView';
import { TitleGrid } from '../components/TitleGrid';
import { fmtTime } from '../services/history';
import { LANGS, serviceById } from '../services/players';
import {
  FALLBACK_TITLES,
  IMG_W185,
  backdropUrl,
  getDetails,
  getRelated,
  getSeasonEpisodes,
  getVideos,
  posterUrl,
} from '../services/tmdb';
import { getTitlePref } from '../services/titlePrefs';
import {
  getFailedServersForTitle,
  loadFailedServerMap,
  titleServerKey,
} from '../services/servers';
import { findArchiveMatch, getArchiveMp4 } from '../services/archive';
import type { ArchiveFilm } from '../services/archive';
import { needsPinToPlay, setPendingPinAction } from '../services/pinGate';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootStackParamList, 'Detail'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

export const DetailScreen = ({ route }: Props): React.JSX.Element => {
  const navigation = useNavigation<Nav>();
  const isFocused = useIsFocused();
  const { settings, toggleFav, inMyList, recordPlayback, history, activeProfile } = useApp();
  const { type, id } = route.params;
  const [detail, setDetail] = useState<FullDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [related, setRelated] = useState<TitleItem[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  // Cine libre (Fase 3): coincidencia de Archive.org + mp4 directo.
  // null = sin coincidencia (el botón no se muestra).
  const [archive, setArchive] = useState<{ film: ArchiveFilm; mp4Url: string } | null>(null);
  // Tráiler de YouTube (Fase 3): null = sin tráiler (el botón no
  // se muestra).
  const [trailerKey, setTrailerKey] = useState<string | null>(null);
  const [season, setSeason] = useState(1);
  const [episode, setEpisode] = useState(1);
  const [episodes, setEpisodes] = useState<EpisodeInfo[]>([]);
  const [service, setService] = useState(settings.service);
  // Idioma inicial: la preferencia de audio del perfil (v1.6.0);
  // la preferencia guardada de este título la puede cambiar
  // después (ver el efecto de carga).
  const [lang, setLang] = useState(settings.audioPref || settings.lang);
  const [shared, setShared] = useState(false);
  const [playing, setPlaying] = useState(false);
  // Servidores marcados "No funciona" para este título (v1.6.0):
  // puntitos de salud en los selectores de servidor.
  const [failedIds, setFailedIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    let cancelled = false;
    loadFailedServerMap()
      .then((map) => {
        if (!cancelled) {
          setFailedIds(
            getFailedServersForTitle(
              map,
              titleServerKey({ type, id } as TitleItem, season, episode),
            ),
          );
        }
      })
      .catch(() => {
        // Sin mapa de fallos: todos los puntitos en verde.
      });
    return () => {
      cancelled = true;
    };
  }, [type, id, season, episode]);
  // ScrollView es componente de función en los tipos nuevos de RN:
  // su instancia es ComponentRef<typeof ScrollView>, no ScrollView.
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  // Al tocar "Reproducir", el siguiente layout del reproductor hace
  // scroll hasta él (ver onLayout del contenedor).
  const scrollToPlayerRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const load = async (): Promise<void> => {
      setLoading(true);
      setLoadError(null);
      setSeason(1);
      setEpisode(1);
      setEpisodes([]);
      setArchive(null);
      setTrailerKey(null);
      try {
        const full = await getDetails(type, id);
        if (cancelled) {
          return;
        }
        setDetail(full);
        // Tráiler (Fase 3) y Cine libre (Fase 3, solo películas):
        // no bloquean la ficha; si fallan, los botones no salen.
        getVideos(type, id)
          .then((trailer) => {
            if (!cancelled) {
              setTrailerKey(trailer ? trailer.key : null);
            }
          })
          .catch(() => {
            // Sin tráiler: el botón no se muestra.
          });
        if (full.type === 'movie') {
          const yearNum = parseInt(full.year || '', 10) || undefined;
          findArchiveMatch(full.title, yearNum)
            .then(async (film) => {
              if (cancelled || !film) {
                return;
              }
              const mp4Url = await getArchiveMp4(film.identifier).catch(() => null);
              if (!cancelled && mp4Url) {
                setArchive({ film, mp4Url });
              }
            })
            .catch(() => {
              // Sin coincidencia: el botón no se muestra.
            });
        }
        // Preferencia guardada de este título (v1.4.0, Fase 1): si
        // el usuario ya eligió un idioma para este título, se usa
        // ese en vez del predeterminado. Solo idioma: los
        // subtítulos los guardará PlayerView en la fase 3 (ver
        // applyTitlePref en titlePrefs.ts).
        try {
          const pref = await getTitlePref(type, id);
          if (pref && LANGS.some((l) => l.value === pref.lang)) {
            setLang(pref.lang);
          }
        } catch {
          // Sin preferencia guardada: queda el predeterminado.
        }
        if (full.type === 'tv' && full.seasons.length > 0) {
          const found = full.seasons.find((s) => s.season_number > 0) || full.seasons[0];
          setSeason(found.season_number);
          try {
            setEpisodes(await getSeasonEpisodes(id, found.season_number));
          } catch {
            setEpisodes([]);
          }
        }
      } catch (e: any) {
        setLoadError(e?.message || 'No se pudo cargar la ficha.');
      }
      setLoading(false);
      setRelatedLoading(true);
      // Relacionados: de TMDB si hay; si no devuelve nada (sin llave
      // o sin recomendaciones), respaldo con títulos del mismo tipo
      // del catálogo local, sin repetir el actual. El "No hay
      // relacionados" solo sale si de verdad no hay ninguno.
      const fallbackRelated = FALLBACK_TITLES.filter(
        (t) => t.type === type && t.id !== id,
      ).slice(0, 12);
      try {
        const rel = await getRelated(type, id);
        setRelated(rel.length > 0 ? rel : fallbackRelated);
      } catch {
        setRelated(fallbackRelated);
      }
      setRelatedLoading(false);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [type, id]);

  const changeSeason = useCallback(
    async (nextSeason: number): Promise<void> => {
      setSeason(nextSeason);
      setEpisode(1);
      try {
        setEpisodes(await getSeasonEpisodes(id, nextSeason));
      } catch {
        setEpisodes([]);
      }
    },
    [id],
  );

  const goToDetail = useCallback(
    (item: TitleItem): void => {
      navigation.navigate('Detail', { type: item.type, id: item.id, title: item.title });
    },
    [navigation],
  );

  // Modo niños con PIN (Fase 3): si el perfil activo es de niño y
  // la ficha NO es familiar, Reproducir exige el PIN antes de
  // reproducir. La acción queda pendiente (pinGate) y la pantalla
  // Pin la ejecuta al acertar.
  const gatePlay = useCallback(
    (run: () => void): void => {
      if (!detail) {
        return;
      }
      if (needsPinToPlay(activeProfile?.isKid ?? false, detail.genreIds)) {
        setPendingPinAction(run);
        navigation.navigate('Pin', {
          label:
            'Para ver "' +
            detail.title +
            '" en el perfil de niño, un adulto debe escribir el PIN.',
        });
        return;
      }
      run();
    },
    [detail, activeProfile, navigation],
  );

  const playInternal = useCallback((): void => {
    if (!detail) {
      return;
    }
    // Un solo toque arranca el video EN la ficha, debajo de la
    // sinopsis, como en el web (v4): nada de pantalla aparte. Guardar
    // en el historial al arrancar, como hace el web.
    recordPlayback({
      id: detail.id,
      type: detail.type,
      title: detail.title,
      poster: detail.poster,
      season: detail.type === 'tv' ? season : 1,
      episode: detail.type === 'tv' ? episode : 1,
      position: 0,
      duration: 0,
      lastWatched: new Date().toISOString(),
    });
    scrollToPlayerRef.current = true;
    setPlaying(true);
  }, [detail, season, episode, recordPlayback]);

  const play = useCallback((): void => {
    gatePlay(playInternal);
  }, [gatePlay, playInternal]);

  // En TV, "Reproducir" NO incrusta el video en la ficha: navega a
  // la pantalla Player a pantalla completa (por encima de las
  // pestañas, sin sidebar). El embed se carga al entrar. El
  // reproductor del propio embed sigue pidiendo su toque de play
  // en UnLimPlay (no documenta autoplay); en MovieMaster el
  // autoplay=1 arranca solo.
  const playTvInternal = useCallback(
    (fromPosition: number): void => {
      if (!detail) {
        return;
      }
      recordPlayback({
        id: detail.id,
        type: detail.type,
        title: detail.title,
        poster: detail.poster,
        season: detail.type === 'tv' ? season : 1,
        episode: detail.type === 'tv' ? episode : 1,
        position: 0,
        duration: 0,
        lastWatched: new Date().toISOString(),
      });
      navigation.navigate('Player', {
        item: detail,
        season,
        episode,
        service,
        lang,
        // Minuto guardado de "Continuar viendo" (0 = desde el
        // inicio). Honesto: el embed no documenta cómo saltar a
        // ese minuto por URL, así que el reproductor empieza desde
        // el inicio y lo dice en pantalla (v1.3.0).
        resumePosition: fromPosition,
      });
    },
    [detail, season, episode, service, lang, navigation, recordPlayback],
  );

  const playTv = useCallback(
    (fromPosition: number): void => {
      gatePlay(() => playTvInternal(fromPosition));
    },
    [gatePlay, playTvInternal],
  );

  // Progreso guardado de este título (misma temporada/episodio):
  // para el botón "Continuar viendo" de la ficha de TV.
  const resumeEntry =
    history.find(
      (h) =>
        h.id === id &&
        h.type === type &&
        (h.season || 1) === season &&
        (h.episode || 1) === episode &&
        h.duration > 0 &&
        h.position > 30 &&
        h.position < h.duration - 10,
    ) || null;

  const shareTitle = useCallback(async (): Promise<void> => {
    if (!detail) {
      return;
    }
    // Equivalente a "Copiar enlace" del web: comparte la ficha
    // pública de TMDB (información, NO el video ni su fuente).
    const tmdbPage =
      'https://www.themoviedb.org/' + (detail.type === 'tv' ? 'tv' : 'movie') + '/' + detail.id;
    try {
      await Share.share({ message: detail.title + ' — mírala en H!Play\n' + tmdbPage });
      setShared(true);
      setTimeout(() => setShared(false), 2000);
    } catch {
      // Compartir cancelado: no pasa nada.
    }
  }, [detail]);

  const isTv = type === 'tv';
  const durationText = detail?.runtime
    ? detail.runtime + ' min'
    : detail?.numberOfSeasons
      ? detail.numberOfSeasons + (detail.numberOfSeasons === 1 ? ' temporada' : ' temporadas')
      : null;

  // ===== FICHA DE TV (7 dic 2026) =====
  // La ficha de celular no sirve en TV: el reproductor incrustado
  // obligaba a darle a "Reproducir" y luego a agrandar la pantalla
  // a mano, y todo quedaba en una columna angosta. En TV la ficha
  // es de dos columnas (póster + información), el selector de
  // servidor e idioma va debajo de la sinopsis, el botón Reproducir
  // es grande y tiene el foco inicial, y al pulsarlo se abre el
  // reproductor a pantalla completa. La rama de celular de abajo
  // NO se toca.
  if (isTV) {
    const langLabel = (LANGS.find((l) => l.value === lang) || LANGS[0]).label;
    return (
      <ScrollView
        style={styles.tvContainer}
        contentContainerStyle={styles.tvContent}>
        {loading && !detail ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={colors.text} />
            <Text style={styles.muted}>Cargando ficha completa…</Text>
          </View>
        ) : null}
        {loadError && !detail ? <Text style={styles.error}>{loadError}</Text> : null}

        {detail ? (
          <>
            <View style={styles.tvRow}>
              {posterUrl(detail.poster, settings.lowData ? IMG_W185 : undefined) ? (
                <Image
                  source={{ uri: posterUrl(detail.poster, settings.lowData ? IMG_W185 : undefined) }}
                  style={styles.tvPoster}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={0}
                  recyclingKey={posterUrl(detail.poster, settings.lowData ? IMG_W185 : undefined)}
                />
              ) : null}
              <View style={styles.tvInfo}>
                <Text style={styles.tvTitle}>{detail.title}</Text>
                <Text style={styles.tvMeta}>
                  {detail.rating ? '★ ' + detail.rating + '  ' : ''}
                  {detail.year ? detail.year + '  ' : ''}
                  <Text style={styles.hd}>HD</Text>
                  {'  ' + (isTv ? 'Serie' : 'Película')}
                  {durationText ? '  ' + durationText : ''}
                </Text>
                {detail.overview ? (
                  <Text style={styles.tvOverview}>{detail.overview}</Text>
                ) : null}
                {detail.genres.length > 0 ? (
                  <View style={styles.chips}>
                    {detail.genres.map((g, i) => {
                      const gid = (detail.genreIds || [])[i];
                      return gid ? (
                        <TvPressable
                          key={g}
                          style={styles.chip}
                          onPress={() =>
                            navigation.navigate('Genre', { id: gid, tipo: detail.type, name: g })
                          }>
                          <Text style={styles.chipText}>{g}</Text>
                        </TvPressable>
                      ) : (
                        <View key={g} style={styles.chip}>
                          <Text style={styles.chipText}>{g}</Text>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
                {detail.cast.length > 0 ? (
                  <Text style={styles.cast}>
                    <Text style={styles.castLabel}>Reparto: </Text>
                    {detail.cast.join(', ')}
                  </Text>
                ) : null}
              </View>
            </View>

            {isTv ? (
              <EpisodePicker
                seasons={detail.seasons}
                season={season}
                episode={episode}
                episodes={episodes}
                onSeasonChange={changeSeason}
                onEpisodeChange={setEpisode}
              />
            ) : null}

            {/* Sin duplicado (v1.6.0): con el reproductor inline
                abierto, los selectores de la ficha se ocultan y
                quedan solo los del reproductor (los de abajo).
                Al cerrar el video vuelven a aparecer. */}
            {!playing ? (
              <WatchControls
                service={service}
                lang={lang}
                onServiceChange={setService}
                onLangChange={setLang}
                failedServices={failedIds}
              />
            ) : null}

            <View style={styles.tvActions}>
              <TvPressable style={styles.tvPlayBtn} onPress={() => playTv(0)} hasTVPreferredFocus>
                <View style={styles.btnContent}>
                  <Ionicons name="play" size={22} color={colors.white} />
                  <Text style={styles.tvPlayLabel}>Reproducir</Text>
                </View>
              </TvPressable>
              {/* Cine libre (Fase 3): solo películas con coincidencia
              en Archive.org. Sin coincidencia, el botón no sale. */}
              {archive ? (
                <TvPressable
                  style={styles.tvArchiveBtn}
                  onPress={() =>
                    navigation.navigate('ArchivePlayer', {
                      identifier: archive.film.identifier,
                      title: detail.title,
                      mp4Url: archive.mp4Url,
                    })
                  }>
                  <View style={styles.btnContent}>
                    <Ionicons name="film" size={20} color={colors.black} />
                    <Text style={styles.tvArchiveLabel}>Cine libre · Mejor opción</Text>
                  </View>
                </TvPressable>
              ) : null}
              {/* Ver tráiler (Fase 3): solo si hay tráiler en TMDB. */}
              {trailerKey ? (
                <TvPressable
                  style={styles.tvGhostBtn}
                  onPress={() =>
                    navigation.navigate('Trailer', {
                      youtubeKey: trailerKey,
                      title: detail.title,
                    })
                  }>
                  <View style={styles.btnContent}>
                    <Ionicons name="play-circle" size={20} color={colors.text} />
                    <Text style={styles.ghostLabel}>Ver tráiler</Text>
                  </View>
                </TvPressable>
              ) : null}
              {resumeEntry ? (
                <TvPressable style={styles.tvGhostBtn} onPress={() => playTv(resumeEntry.position)}>
                  <View style={styles.btnContent}>
                    <Ionicons name="play-circle" size={20} color={colors.text} />
                    <Text style={styles.ghostLabel}>
                      Continuar viendo · {fmtTime(resumeEntry.position)}
                    </Text>
                  </View>
                </TvPressable>
              ) : null}
              <TvPressable
                style={[styles.tvGhostBtn, inMyList(detail.id, detail.type) && styles.favActive]}
                onPress={() => toggleFav(detail)}>
                <View style={styles.btnContent}>
                  <Ionicons
                    name={inMyList(detail.id, detail.type) ? 'heart' : 'heart-outline'}
                    size={20}
                    color={inMyList(detail.id, detail.type) ? colors.pink : colors.text}
                  />
                  <Text style={styles.ghostLabel}>
                    {inMyList(detail.id, detail.type) ? 'En mi lista' : 'Mi lista'}
                  </Text>
                </View>
              </TvPressable>
              <TvPressable style={styles.tvGhostBtn} onPress={shareTitle}>
                <View style={styles.btnContent}>
                  <Ionicons
                    name={shared ? 'checkmark' : 'share-social'}
                    size={20}
                    color={colors.text}
                  />
                  <Text style={styles.ghostLabel}>{shared ? 'Compartido' : 'Compartir'}</Text>
                </View>
              </TvPressable>
            </View>
            <Text style={styles.tvServiceLine}>
              Se reproducirá con {serviceById(service).shortLabel} · {langLabel}
            </Text>

            <Text style={styles.relatedTitle}>Relacionados</Text>
            {relatedLoading ? (
              <Text style={styles.muted}>Cargando relacionados…</Text>
            ) : (
              <TitleGrid
                items={related}
                onSelect={goToDetail}
                emptyText="No hay relacionados para este título."
              />
            )}
            <View style={{ height: 24 }} />
          </>
        ) : null}
      </ScrollView>
    );
  }

  return (
    <ScrollView ref={scrollRef} style={styles.container}>
      {detail?.backdrop ? (
        <View style={styles.backdrop}>
          <Image
            source={{ uri: backdropUrl(detail.backdrop) }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={0}
            recyclingKey={backdropUrl(detail.backdrop)}
          />
          <LinearGradient
            colors={['rgba(11,11,18,0.25)', 'rgba(11,11,18,0.75)', colors.bg]}
            locations={[0, 0.55, 1]}
            style={styles.backdropFade}
          />
        </View>
      ) : (
        // Sin backdrop (catálogo de ejemplo o ficha sin imagen) la
        // pantalla quedaba negra. Degradado + póster grande en vez
        // de vacío: misma altura que el backdrop para que el cálculo
        // de scroll al reproductor no cambie.
        <View style={styles.backdropPlaceholder}>
          <LinearGradient
            colors={[colors.redDark, '#1d1d28', colors.bg]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.placeholderInner}>
            {detail && posterUrl(detail.poster, settings.lowData ? IMG_W185 : undefined) ? (
              <Image
                source={{ uri: posterUrl(detail.poster, settings.lowData ? IMG_W185 : undefined) }}
                style={styles.placeholderPoster}
                contentFit="cover"
                cachePolicy="memory-disk"
                transition={0}
                recyclingKey={posterUrl(detail.poster, settings.lowData ? IMG_W185 : undefined)}
              />
            ) : null}
          </View>
          <LinearGradient
            colors={['rgba(11,11,18,0.25)', 'rgba(11,11,18,0.75)', colors.bg]}
            locations={[0, 0.55, 1]}
            style={styles.backdropFadeOverlay}
          />
        </View>
      )}

      <View style={styles.body}>
        {loading && !detail ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={colors.text} />
            <Text style={styles.muted}>Cargando ficha completa…</Text>
          </View>
        ) : null}
        {loadError && !detail ? <Text style={styles.error}>{loadError}</Text> : null}

        {detail ? (
          <>
            <View style={styles.head}>
              {posterUrl(detail.poster, settings.lowData ? IMG_W185 : undefined) ? (
                <Image
                  source={{ uri: posterUrl(detail.poster, settings.lowData ? IMG_W185 : undefined) }}
                  style={styles.poster}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={0}
                  recyclingKey={posterUrl(detail.poster, settings.lowData ? IMG_W185 : undefined)}
                />
              ) : null}
              <View style={styles.headInfo}>
                <Text style={styles.title}>{detail.title}</Text>
                <Text style={styles.meta}>
                  {detail.rating ? '★ ' + detail.rating + '  ' : ''}
                  {detail.year ? detail.year + '  ' : ''}
                  <Text style={styles.hd}>HD</Text>
                  {'  ' + (isTv ? 'Serie' : 'Película')}
                  {durationText ? '  ' + durationText : ''}
                </Text>
              </View>
            </View>

            {detail.overview ? <Text style={styles.overview}>{detail.overview}</Text> : null}

            {detail.genres.length > 0 ? (
              <View style={styles.chips}>
                {detail.genres.map((g, i) => {
                  const gid = (detail.genreIds || [])[i];
                  return gid ? (
                    <Pressable
                      key={g}
                      style={styles.chip}
                      onPress={() =>
                        navigation.navigate('Genre', { id: gid, tipo: detail.type, name: g })
                      }>
                      <Text style={styles.chipText}>{g}</Text>
                    </Pressable>
                  ) : (
                    <View key={g} style={styles.chip}>
                      <Text style={styles.chipText}>{g}</Text>
                    </View>
                  );
                })}
              </View>
            ) : null}

            {detail.cast.length > 0 ? (
              <Text style={styles.cast}>
                <Text style={styles.castLabel}>Reparto: </Text>
                {detail.cast.join(', ')}
              </Text>
            ) : null}

            {isTv ? (
              <EpisodePicker
                seasons={detail.seasons}
                season={season}
                episode={episode}
                episodes={episodes}
                onSeasonChange={changeSeason}
                onEpisodeChange={setEpisode}
              />
            ) : null}

            {/* Sin duplicado (v1.6.0): con el reproductor inline
                abierto, los selectores de la ficha se ocultan y
                quedan solo los del reproductor (los de abajo).
                Al cerrar el video vuelven a aparecer. */}
            {!playing ? (
              <WatchControls
                service={service}
                lang={lang}
                onServiceChange={setService}
                onLangChange={setLang}
                failedServices={failedIds}
              />
            ) : null}

            <View style={styles.actions}>
              <Pressable style={styles.playBtn} onPress={play}>
                <View style={styles.btnContent}>
                  <Ionicons name="play" size={18} color={colors.white} />
                  <Text style={styles.playLabel}>Reproducir</Text>
                </View>
              </Pressable>
              {archive ? (
                <Pressable
                  style={styles.archiveBtn}
                  onPress={() =>
                    navigation.navigate('ArchivePlayer', {
                      identifier: archive.film.identifier,
                      title: detail.title,
                      mp4Url: archive.mp4Url,
                    })
                  }>
                  <View style={styles.btnContent}>
                    <Ionicons name="film" size={18} color={colors.black} />
                    <Text style={styles.archiveLabel}>Cine libre · Mejor opción</Text>
                  </View>
                </Pressable>
              ) : null}
              {trailerKey ? (
                <Pressable
                  style={styles.ghostBtn}
                  onPress={() =>
                    navigation.navigate('Trailer', {
                      youtubeKey: trailerKey,
                      title: detail.title,
                    })
                  }>
                  <View style={styles.btnContent}>
                    <Ionicons name="play-circle" size={18} color={colors.text} />
                    <Text style={styles.ghostLabel}>Ver tráiler</Text>
                  </View>
                </Pressable>
              ) : null}
              <Pressable
                style={[styles.ghostBtn, inMyList(detail.id, detail.type) && styles.favActive]}
                onPress={() => toggleFav(detail)}>
                <View style={styles.btnContent}>
                  <Ionicons
                    name={inMyList(detail.id, detail.type) ? 'heart' : 'heart-outline'}
                    size={18}
                    color={inMyList(detail.id, detail.type) ? colors.pink : colors.text}
                  />
                  <Text style={styles.ghostLabel}>
                    {inMyList(detail.id, detail.type) ? 'En mi lista' : 'Mi lista'}
                  </Text>
                </View>
              </Pressable>
              <Pressable style={styles.ghostBtn} onPress={shareTitle}>
                <View style={styles.btnContent}>
                  <Ionicons
                    name={shared ? 'checkmark' : 'share-social'}
                    size={18}
                    color={colors.text}
                  />
                  <Text style={styles.ghostLabel}>{shared ? 'Compartido' : 'Compartir'}</Text>
                </View>
              </Pressable>
            </View>

            {/* El reproductor solo vive mientras esta ficha tiene el
            foco: si se abre otra ficha desde Relacionados, el video
            se desmonta y su audio se corta (antes seguía sonando
            debajo). Al volver, se vuelve a montar. */}
            {playing && isFocused ? (
              <View
                style={styles.playerWrap}
                onLayout={(e) => {
                  if (scrollToPlayerRef.current) {
                    scrollToPlayerRef.current = false;
                    // layout.y es relativo al body; el body empieza
                    // en el contenido en 260 (backdrop o placeholder)
                    // - 60 (marginTop) = 200 siempre.
                    const bodyTop = 200;
                    scrollRef.current?.scrollTo({
                      y: Math.max(0, bodyTop + e.nativeEvent.layout.y - 8),
                      animated: true,
                    });
                  }
                }}>
                <PlayerView
                  item={detail}
                  season={season}
                  episode={episode}
                  initialService={service}
                  initialLang={lang}
                  layout="inline"
                  onClose={() => setPlaying(false)}
                />
              </View>
            ) : null}
          </>
        ) : null}

        <Text style={styles.relatedTitle}>Relacionados</Text>
        {relatedLoading ? (
          <Text style={styles.muted}>Cargando relacionados…</Text>
        ) : (
          <TitleGrid
            items={related}
            onSelect={goToDetail}
            emptyText="No hay relacionados para este título."
          />
        )}
        <View style={{ height: 24 }} />
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  backdrop: {
    width: '100%',
    height: 260,
  },
  backdropFade: {
    flex: 1,
  },
  backdropPlaceholder: {
    width: '100%',
    height: 260,
    overflow: 'hidden',
  },
  placeholderInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderPoster: {
    width: 120,
    aspectRatio: 2 / 3,
    borderRadius: 10,
  },
  backdropFadeOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  body: {
    paddingHorizontal: spacing.lg,
    marginTop: -60,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 24,
  },
  muted: {
    color: colors.muted,
  },
  error: {
    color: colors.text,
    marginTop: 24,
  },
  head: {
    flexDirection: 'row',
    gap: 14,
    alignItems: 'flex-end',
  },
  poster: {
    width: 110,
    aspectRatio: 2 / 3,
    borderRadius: 10,
    backgroundColor: colors.bgCard,
  },
  headInfo: {
    flex: 1,
    paddingBottom: 4,
  },
  title: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '900',
  },
  meta: {
    color: colors.text,
    marginTop: 6,
    lineHeight: 20,
  },
  hd: {
    color: colors.cyan,
    fontWeight: '800',
  },
  overview: {
    color: colors.text,
    marginTop: spacing.lg,
    lineHeight: 22,
    fontSize: sizes.bodyFont,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: spacing.md,
  },
  chip: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 14,
    minHeight: 40,
    justifyContent: 'center',
  },
  chipText: {
    color: colors.text,
    fontWeight: '700',
  },
  cast: {
    color: colors.muted,
    marginTop: spacing.md,
    lineHeight: 20,
  },
  castLabel: {
    color: colors.text,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: spacing.lg,
  },
  playBtn: {
    backgroundColor: colors.red,
    borderRadius: 10,
    paddingHorizontal: 22,
    minHeight: 52,
    justifyContent: 'center',
  },
  // Cine libre (Fase 3): botón destacado en cian, distinto del
  // Reproducir rojo, para que se vea que es otra fuente.
  archiveBtn: {
    backgroundColor: colors.cyan,
    borderRadius: 10,
    paddingHorizontal: 22,
    minHeight: 52,
    justifyContent: 'center',
  },
  archiveLabel: {
    color: colors.black,
    fontWeight: '800',
    fontSize: 16,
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
  ghostBtn: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 18,
    minHeight: 52,
    justifyContent: 'center',
  },
  favActive: {
    borderColor: colors.pink,
  },
  ghostLabel: {
    color: colors.text,
    fontWeight: '700',
  },
  playerWrap: {
    marginTop: spacing.lg,
  },
  relatedTitle: {
    color: colors.text,
    fontSize: sizes.titleFont,
    fontWeight: '800',
    marginTop: spacing.xl,
  },
  // ---- Ficha de TV ----
  tvContainer: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: screenPad,
    paddingTop: tvSafeTop,
  },
  tvContent: {
    paddingBottom: tvSafeBottom + 24,
  },
  tvRow: {
    flexDirection: 'row',
    gap: 28,
    alignItems: 'flex-start',
  },
  tvPoster: {
    width: 220,
    aspectRatio: 2 / 3,
    borderRadius: 12,
    backgroundColor: colors.bgCard,
  },
  tvInfo: {
    flex: 1,
  },
  tvTitle: {
    color: colors.text,
    fontSize: 34,
    fontWeight: '900',
    lineHeight: 40,
  },
  tvMeta: {
    color: colors.text,
    fontSize: 18,
    marginTop: 8,
    lineHeight: 24,
  },
  tvOverview: {
    color: colors.text,
    fontSize: 18,
    lineHeight: 27,
    marginTop: spacing.lg,
  },
  tvActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: spacing.xl,
  },
  tvPlayBtn: {
    backgroundColor: colors.red,
    borderRadius: 12,
    paddingHorizontal: 32,
    minHeight: 64,
    justifyContent: 'center',
  },
  tvArchiveBtn: {
    backgroundColor: colors.cyan,
    borderRadius: 12,
    paddingHorizontal: 32,
    minHeight: 64,
    justifyContent: 'center',
  },
  tvArchiveLabel: {
    color: colors.black,
    fontWeight: '800',
    fontSize: 20,
  },
  tvPlayLabel: {
    color: colors.white,
    fontWeight: '800',
    fontSize: 20,
  },
  tvGhostBtn: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 22,
    minHeight: 64,
    justifyContent: 'center',
  },
  tvServiceLine: {
    color: colors.muted,
    fontSize: sizes.smallFont,
    marginTop: spacing.md,
  },
});
