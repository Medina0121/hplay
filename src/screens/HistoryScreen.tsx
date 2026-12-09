// Pantalla de Historial: todo lo visto, con fecha, minuto y
// progreso; tocar reanuda en el minuto guardado.

import React, { useCallback } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { HistoryEntry } from '../types';
import { colors, pct, screenPad, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { fmtDate, fmtTime } from '../services/history';
import { TvPressable } from '../components/TvFocus';
import { posterUrl, IMG_W185 } from '../services/tmdb';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export const HistoryScreen = (): React.JSX.Element => {
  const navigation = useNavigation<Nav>();
  const { history, settings, clearHistory } = useApp();

  const resume = useCallback(
    (h: HistoryEntry): void => {
      navigation.navigate('Player', {
        item: {
          id: h.id,
          type: h.type,
          title: h.title,
          poster: h.poster,
          year: '',
          rating: null,
          backdrop: null,
          overview: '',
        },
        season: h.season,
        episode: h.episode,
        service: settings.service,
        lang: settings.audioPref || settings.lang,
        resumePosition: h.position,
      });
    },
    [navigation, settings],
  );

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Historial</Text>
      <Text style={styles.subtitle}>
        Todo lo que has visto, con la fecha y el minuto donde te quedaste.
      </Text>
      {history.length === 0 ? (
        <Text style={styles.empty}>Aún no has visto nada. Reproduce un título y aparecerá aquí.</Text>
      ) : (
        <>
          <TvPressable style={styles.clearBtn} onPress={clearHistory}>
            <Text style={styles.clearLabel}>Borrar historial</Text>
          </TvPressable>
          <FlatList
            data={history}
            removeClippedSubviews
            maxToRenderPerBatch={8}
            windowSize={7}
            initialNumToRender={10}
            keyExtractor={(h) => h.type + '-' + h.id + '-' + h.season + 'x' + h.episode}
            renderItem={({ item: h }) => {
              const percent =
                h.duration > 0 ? Math.min(100, Math.round((h.position / h.duration) * 100)) : 0;
              const uri = posterUrl(h.poster, settings.lowData ? IMG_W185 : undefined);
              return (
                <TvPressable style={styles.row} onPress={() => resume(h)}>
                  {uri ? (
                    <Image
                      source={{ uri }}
                      style={styles.poster}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      transition={0}
                      recyclingKey={uri}
                    />
                  ) : (
                    <View style={[styles.poster, styles.noPoster]}>
                      <Text style={styles.noPosterText}>{h.title}</Text>
                    </View>
                  )}
                  <View style={styles.rowInfo}>
                    <Text style={styles.rowTitle} numberOfLines={2}>
                      {h.title}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {h.type === 'tv' ? 'T' + h.season + ' E' + h.episode + ' · ' : ''}
                      {fmtDate(h.lastWatched)}
                    </Text>
                    <View style={styles.progressBar}>
                      <View style={[styles.progressFill, { width: pct(percent) }]} />
                    </View>
                    <Text style={styles.rowMeta}>
                      {h.duration > 0
                        ? 'Vas en ' +
                          fmtTime(h.position) +
                          ' · te faltan ' +
                          fmtTime(h.duration - h.position)
                        : 'Sin minuto guardado'}
                    </Text>
                  </View>
                </TvPressable>
              );
            }}
          />
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: screenPad,
  },
  title: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '900',
  },
  subtitle: {
    color: colors.muted,
    marginTop: 4,
  },
  empty: {
    color: colors.muted,
    marginTop: spacing.lg,
    lineHeight: 20,
  },
  clearBtn: {
    alignSelf: 'flex-start',
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
    marginTop: spacing.md,
  },
  clearLabel: {
    color: colors.text,
    fontWeight: '700',
  },
  row: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  poster: {
    width: 72,
    aspectRatio: 2 / 3,
    borderRadius: 8,
    backgroundColor: colors.bgCard,
  },
  noPoster: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  noPosterText: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 12,
    textAlign: 'center',
  },
  rowInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  rowTitle: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 16,
  },
  rowMeta: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 2,
  },
  progressBar: {
    height: 4,
    backgroundColor: colors.border,
    borderRadius: 2,
    marginTop: 8,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.red,
  },
});
