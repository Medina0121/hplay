// Pantalla de Cine libre: reproduce el mp4 de Archive.org directo
// con expo-video (SDK 58: useVideoPlayer + VideoView con
// nativeControls, docs versionados). Pantalla completa, título
// visible y botón Cerrar. Si el mp4 no carga, mensaje honesto con
// botón de reintentar.
//
// El mp4 puede venir ya resuelto (desde Detalle) o resolverse aquí
// por identifier (desde la fila de Inicio). Sin mp4, no hay video
// que poner: se dice y no se finge nada.

import React, { useCallback, useEffect, useState } from 'react';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { colors, isTV, screenPad, spacing, tvSafeBottom, tvSafeTop } from '../theme';
import { TvPressable } from '../components/TvFocus';
import { ExternalCastControls } from '../components/CastButton';
import { getArchiveMp4 } from '../services/archive';
import type { ExternalCastMedia } from '../services/externalCast';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootStackParamList, 'ArchivePlayer'>;

// El reproductor en sí: con la URL ya resuelta. Vive aparte para
// que useVideoPlayer reciba una fuente estable y el reintento
// remonte el reproductor con una key nueva. `suspended` pausa el
// video local mientras se reproduce en otra TV (Chromecast/DLNA).
const ArchiveVideo = ({
  uri,
  suspended,
  onRetry,
  onClose,
}: {
  uri: string;
  suspended: boolean;
  onRetry: () => void;
  onClose: () => void;
}): React.JSX.Element => {
  const player = useVideoPlayer(uri, (p) => {
    p.play();
  });
  useEffect(() => {
    if (suspended) {
      player.pause();
    }
  }, [suspended, player]);
  // status: 'idle' | 'loading' | 'readyToPlay' | 'error' (expo-video
  // SDK 58). 'error' es la señal de que el mp4 no cargó.
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const failed = status === 'error';
  const loading = status === 'idle' || status === 'loading';
  return (
    <View style={styles.videoWrap}>
      {!failed ? (
        <VideoView
          style={styles.video}
          player={player}
          nativeControls
          contentFit="contain"
          fullscreenOptions={{ enable: true }}
        />
      ) : null}
      {loading ? (
        <View style={styles.overlay} pointerEvents="none">
          <ActivityIndicator color={colors.text} size="large" />
          <Text style={styles.overlayText}>Cargando película…</Text>
        </View>
      ) : null}
      {failed ? (
        <View style={styles.overlay}>
          <Text style={styles.errorTitle}>No se pudo cargar el video</Text>
          <Text style={styles.overlayText}>
            El archivo de Archive.org no cargó. Puede ser tu conexión o que el archivo no esté
            disponible ahora mismo.
          </Text>
          <TvPressable style={styles.retryBtn} onPress={onRetry} hasTVPreferredFocus>
            <Text style={styles.retryLabel}>Reintentar</Text>
          </TvPressable>
          <TvPressable style={styles.ghostBtn} onPress={onClose}>
            <Text style={styles.ghostLabel}>Cerrar</Text>
          </TvPressable>
        </View>
      ) : null}
    </View>
  );
};

export const ArchivePlayerScreen = ({ route, navigation }: Props): React.JSX.Element => {
  const { identifier, title, mp4Url } = route.params;
  const [url, setUrl] = useState<string | null>(mp4Url || null);
  const [resolving, setResolving] = useState(!mp4Url);
  const [resolveError, setResolveError] = useState(false);
  // Cada reintento remonta el reproductor desde cero.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (mp4Url) {
      return undefined;
    }
    let cancelled = false;
    const resolve = async (): Promise<void> => {
      setResolving(true);
      setResolveError(false);
      try {
        const found = await getArchiveMp4(identifier);
        if (cancelled) {
          return;
        }
        if (found) {
          setUrl(found);
        } else {
          setResolveError(true);
        }
      } catch {
        if (!cancelled) {
          setResolveError(true);
        }
      }
      if (!cancelled) {
        setResolving(false);
      }
    };
    resolve();
    return () => {
      cancelled = true;
    };
  }, [identifier, mp4Url, attempt]);

  const close = (): void => navigation.goBack();
  const retry = (): void => {
    setUrl(mp4Url || null);
    setAttempt((a) => a + 1);
  };

  // Enviar a TV (Chromecast/DLNA, solo Cine libre): mientras la
  // película suena en otra TV, el video local queda en pausa para
  // no sonar dos veces.
  const [externalActive, setExternalActive] = useState(false);
  const handleCastingChange = useCallback((active: boolean) => {
    setExternalActive(active);
  }, []);
  // Póster para el receptor de Chromecast: miniatura oficial de
  // Archive.org para este identificador.
  const castMedia: ExternalCastMedia | null = url
    ? {
        url,
        title,
        posterUrl: `https://archive.org/services/img/${identifier}`,
      }
    : null;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.kicker}>CINE LIBRE · ARCHIVE.ORG</Text>
          <Text style={styles.title} numberOfLines={2}>
            {title}
          </Text>
        </View>
        <TvPressable style={styles.closeBtn} onPress={close} hasTVPreferredFocus>
          <Text style={styles.closeLabel}>Cerrar</Text>
        </TvPressable>
      </View>
      {resolving ? (
        <View style={styles.overlay}>
          <ActivityIndicator color={colors.text} size="large" />
          <Text style={styles.overlayText}>Buscando el video en Archive.org…</Text>
        </View>
      ) : resolveError || !url ? (
        <View style={styles.overlay}>
          <Text style={styles.errorTitle}>Sin video disponible</Text>
          <Text style={styles.overlayText}>
            Esta película no tiene un archivo de video disponible en Archive.org ahora mismo.
          </Text>
          <TvPressable style={styles.retryBtn} onPress={retry} hasTVPreferredFocus>
            <Text style={styles.retryLabel}>Reintentar</Text>
          </TvPressable>
          <TvPressable style={styles.ghostBtn} onPress={close}>
            <Text style={styles.ghostLabel}>Cerrar</Text>
          </TvPressable>
        </View>
      ) : (
        <ArchiveVideo
          key={attempt}
          uri={url}
          suspended={externalActive}
          onRetry={retry}
          onClose={close}
        />
      )}
      {externalActive ? (
        <Text style={styles.castingNote}>
          Reproduciendo en la TV · el video local está en pausa.
        </Text>
      ) : null}
      {url && !isTV ? (
        <ExternalCastControls media={castMedia} onCastingChange={handleCastingChange} />
      ) : null}
      <Text style={styles.note}>
        Película clásica de dominio público de Archive.org. No es un estreno.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.black,
    paddingTop: isTV ? tvSafeTop : spacing.lg,
    paddingBottom: isTV ? tvSafeBottom : spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: screenPad,
    paddingBottom: 12,
  },
  headerText: {
    flex: 1,
  },
  kicker: {
    color: colors.cyan,
    fontWeight: '800',
    letterSpacing: 2,
    fontSize: 12,
  },
  title: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '900',
    marginTop: 4,
  },
  closeBtn: {
    backgroundColor: colors.red,
    borderRadius: 8,
    paddingHorizontal: 18,
    minHeight: 48,
    justifyContent: 'center',
  },
  closeLabel: {
    color: colors.white,
    fontWeight: '800',
  },
  videoWrap: {
    flex: 1,
    backgroundColor: colors.black,
  },
  video: {
    flex: 1,
  },
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 24,
    backgroundColor: colors.black,
  },
  overlayText: {
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 20,
  },
  errorTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  retryBtn: {
    backgroundColor: colors.red,
    borderRadius: 8,
    paddingHorizontal: 22,
    minHeight: 48,
    justifyContent: 'center',
    marginTop: 8,
  },
  retryLabel: {
    color: colors.white,
    fontWeight: '800',
  },
  ghostBtn: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 22,
    minHeight: 48,
    justifyContent: 'center',
  },
  ghostLabel: {
    color: colors.text,
    fontWeight: '700',
  },
  note: {
    color: colors.muted,
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: screenPad,
    paddingTop: 12,
  },
  castingNote: {
    color: colors.cyan,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    paddingHorizontal: screenPad,
    paddingTop: 12,
  },
});
