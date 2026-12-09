// "Qué vemos esta noche" (Fase 2, v1.4.0): propone 3–5 opciones
// sacadas de Mi Lista + recomendaciones, y elige una al azar.
// Todo es local, en este dispositivo: no hay backend ni
// sincronización entre dispositivos, así que cada dispositivo
// (y cada perfil) propone a partir de su propia Mi Lista e
// historial. Sin Mi Lista, usa tendencias + populares.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { TitleItem } from '../types';
import { colors, screenPad, sizes, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { TitleGrid } from '../components/TitleGrid';
import { TvPressable } from '../components/TvFocus';
import { GradientButton } from '../components/MovieCard';
import { getFamilyMovies, getPopularMovies, getRelated, getTrending, posterUrl } from '../services/tmdb';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const shuffle = <T,>(arr: T[]): T[] => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const dedup = (items: TitleItem[]): TitleItem[] => {
  const seen = new Set<string>();
  return items.filter((it) => {
    const key = it.type + '-' + it.id;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
};

export const TonightScreen = (): React.JSX.Element => {
  const navigation = useNavigation<Nav>();
  const { myList, history, settings, activeProfile } = useApp();
  const [options, setOptions] = useState<TitleItem[]>([]);
  const [picked, setPicked] = useState<TitleItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  // Construye una ronda de 3–5 opciones. excludeIds evita repetir
  // la ronda anterior cuando hay suficientes candidatos; si no los
  // hay, se permite repetir para no dejar la pantalla vacía.
  const buildOptions = useCallback(
    async (excludeIds: Set<string>): Promise<void> => {
      setLoading(true);
      setError(null);
      setPicked(null);
      try {
        const listItems: TitleItem[] = myList.map((e) => ({
          id: e.id,
          type: e.type,
          title: e.title,
          year: e.year,
          rating: null,
          poster: e.poster,
          backdrop: null,
          overview: '',
        }));
        let candidates: TitleItem[] = [];
        // Perfil niño: solo cine familiar (animación/familia), sin
        // importar lo que haya en Mi Lista o en el historial.
        if (activeProfile?.isKid) {
          candidates = await getFamilyMovies().catch((): TitleItem[] => []);
        } else if (listItems.length > 0) {
          const sources = [
            ...listItems.slice(0, 4),
            ...history
              .filter((h) => !listItems.some((l) => l.id === h.id && l.type === h.type))
              .slice(0, 2)
              .map((h) => ({
                id: h.id,
                type: h.type,
                title: h.title,
                year: '',
                rating: null as string | null,
                poster: h.poster,
                backdrop: null as string | null,
                overview: '',
              })),
          ];
          const lists = await Promise.all(
            sources.map((s) => getRelated(s.type, s.id).catch((): TitleItem[] => [])),
          );
          candidates = dedup([...listItems, ...lists.flat()]);
        } else {
          const [trend, popular] = await Promise.all([
            getTrending().catch((): TitleItem[] => []),
            getPopularMovies().catch((): TitleItem[] => []),
          ]);
          candidates = dedup([...trend, ...popular]);
        }
        let fresh = candidates.filter((c) => !excludeIds.has(c.type + '-' + c.id));
        if (fresh.length < 3) {
          fresh = candidates;
        }
        if (mountedRef.current) {
          setOptions(shuffle(fresh).slice(0, 5));
        }
      } catch (e: any) {
        if (mountedRef.current) {
          setError(e?.message || 'No se pudieron armar las opciones.');
          setOptions([]);
        }
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    },
    [myList, history, activeProfile],
  );

  useEffect(() => {
    mountedRef.current = true;
    const load = async (): Promise<void> => {
      await buildOptions(new Set());
    };
    load();
    return () => {
      mountedRef.current = false;
    };
  }, [buildOptions]);

  const pickRandom = useCallback((): void => {
    if (options.length === 0) {
      return;
    }
    setPicked(options[Math.floor(Math.random() * options.length)]);
  }, [options]);

  const nextRound = useCallback((): void => {
    buildOptions(new Set(options.map((o) => o.type + '-' + o.id)));
  }, [buildOptions, options]);

  const playPicked = useCallback((): void => {
    if (!picked) {
      return;
    }
    navigation.navigate('Player', {
      item: picked,
      season: 1,
      episode: 1,
      service: settings.service,
      lang: settings.audioPref || settings.lang,
      resumePosition: 0,
    });
  }, [navigation, picked, settings]);

  const openPickedDetail = useCallback((): void => {
    if (!picked) {
      return;
    }
    navigation.navigate('Detail', { type: picked.type, id: picked.id, title: picked.title });
  }, [navigation, picked]);

  const pickedUri = picked ? posterUrl(picked.poster) : '';

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.intro}>
        {myList.length > 0
          ? 'De tu lista y de títulos parecidos: elige una al azar o pide otra ronda.'
          : 'Aún no tienes nada en Mi Lista: te proponemos lo más visto del momento.'}
      </Text>

      <View style={styles.actions}>
        <TvPressable
          style={[styles.actionBtn, styles.randomBtn]}
          onPress={pickRandom}
          accessibilityLabel="Elegir al azar">
          <Ionicons name="shuffle" size={20} color={colors.white} />
          <Text style={styles.actionLabel}>Elegir al azar</Text>
        </TvPressable>
        <TvPressable
          style={[styles.actionBtn, styles.otherBtn]}
          onPress={nextRound}
          accessibilityLabel="Otra opción">
          <Ionicons name="refresh" size={20} color={colors.text} />
          <Text style={[styles.actionLabel, styles.otherLabel]}>Otra opción</Text>
        </TvPressable>
      </View>

      {loading ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator color={colors.text} />
          <Text style={styles.muted}>Armando opciones…</Text>
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {picked ? (
        <View style={styles.picked}>
          <Text style={styles.pickedTitle}>Esta noche vemos…</Text>
          <View style={styles.pickedRow}>
            {pickedUri ? (
              <Image
                source={{ uri: pickedUri }}
                style={styles.pickedPoster}
                contentFit="cover"
                cachePolicy="memory-disk"
                transition={0}
              />
            ) : (
              <View style={[styles.pickedPoster, styles.noPoster]}>
                <Text style={styles.noPosterText}>{picked.title}</Text>
              </View>
            )}
            <View style={styles.pickedInfo}>
              <Text style={styles.pickedName} numberOfLines={3}>
                {picked.title}
              </Text>
              <Text style={styles.pickedMeta}>
                {picked.type === 'tv' ? 'Serie' : 'Película'}
                {picked.year ? ' · ' + picked.year : ''}
                {picked.rating ? ' · ★ ' + picked.rating : ''}
              </Text>
              {picked.overview ? (
                <Text style={styles.pickedOverview} numberOfLines={4}>
                  {picked.overview}
                </Text>
              ) : null}
              <View style={styles.pickedButtons}>
                <GradientButton label="▶ Reproducir" onPress={playPicked} />
                <TvPressable style={styles.detailBtn} onPress={openPickedDetail}>
                  <Text style={styles.detailLabel}>Ver ficha</Text>
                </TvPressable>
              </View>
            </View>
          </View>
        </View>
      ) : null}

      {!loading && !error && options.length > 0 ? (
        <TitleGrid title="Opciones de esta noche" items={options} onSelect={setPicked} />
      ) : null}
      {!loading && !error && options.length === 0 ? (
        <Text style={styles.muted}>
          No hay opciones por ahora. Agrega algo a Mi Lista o revisa tu conexión.
        </Text>
      ) : null}
      <View style={{ height: 24 }} />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: screenPad,
  },
  intro: {
    color: colors.muted,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: spacing.lg,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 10,
    minHeight: 52,
    borderWidth: 1,
  },
  randomBtn: {
    backgroundColor: colors.red,
    borderColor: colors.red,
  },
  otherBtn: {
    backgroundColor: colors.bgSoft,
    borderColor: colors.border,
  },
  actionLabel: {
    color: colors.white,
    fontWeight: '800',
    fontSize: 16,
  },
  otherLabel: {
    color: colors.text,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: spacing.lg,
  },
  muted: {
    color: colors.muted,
    marginTop: spacing.lg,
    lineHeight: 20,
  },
  error: {
    color: colors.text,
    backgroundColor: '#3a1114',
    borderRadius: 8,
    padding: 12,
    marginTop: spacing.lg,
  },
  picked: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.cyan,
    borderRadius: 12,
    padding: spacing.lg,
    marginTop: spacing.lg,
  },
  pickedTitle: {
    color: colors.cyan,
    fontWeight: '800',
    fontSize: 16,
  },
  pickedRow: {
    flexDirection: 'row',
    gap: spacing.lg,
    marginTop: spacing.md,
  },
  pickedPoster: {
    width: 140,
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
  pickedInfo: {
    flex: 1,
  },
  pickedName: {
    color: colors.text,
    fontSize: sizes.titleFont,
    fontWeight: '800',
  },
  pickedMeta: {
    color: colors.muted,
    marginTop: 4,
  },
  pickedOverview: {
    color: colors.muted,
    marginTop: 8,
    lineHeight: 20,
  },
  pickedButtons: {
    gap: 10,
    marginTop: spacing.lg,
  },
  detailBtn: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailLabel: {
    color: colors.text,
    fontWeight: '700',
  },
});
