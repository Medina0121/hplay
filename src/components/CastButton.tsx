// Controles para mandar Cine libre a cualquier TV sin H!Play:
// Chromecast (diálogo del sistema de Google Cast) y DLNA
// (descubrimiento SSDP + SOAP). Solo aparece en
// ArchivePlayerScreen: los 5 servidores embed no tienen archivo
// directo y no se pueden mandar por esta vía.
//
// El botón nativo de Cast se monta oculto (opacity 0) porque el
// SDK de Android exige que haya uno en pantalla para que
// showCastDialog() funcione; el botón visible es propio, para
// controlar errores y estado con mensajes en español.
//
// En TV no se muestra: el celular es el que manda, no la TV.

import React, { useEffect, useSyncExternalStore } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { CastButton as NativeCastButton } from 'react-native-google-cast';
import { colors, isTV, spacing } from '../theme';
import { TvPressable } from './TvFocus';
import { externalCast, formatClock } from '../services/externalCast';
import type { DlnaRenderer, ExternalCastMedia } from '../services/externalCast';

interface Props {
  /** Null mientras el mp4 no está resuelto: sin URL no hay nada que mandar. */
  media: ExternalCastMedia | null;
  /** Avisa a la pantalla para pausar el video local mientras se castea. */
  onCastingChange: (active: boolean) => void;
}

export const ExternalCastControls = ({
  media,
  onCastingChange,
}: Props): React.JSX.Element | null => {
  const state = useSyncExternalStore(externalCast.subscribe, externalCast.getState);

  const casting =
    state.kind !== null &&
    (state.phase === 'connecting' ||
      state.phase === 'playing' ||
      state.phase === 'paused');
  const showDlnaList =
    state.kind === 'dlna' && state.phase === 'idle' && state.renderers.length > 0;
  const busy = state.phase === 'discovering' || state.phase === 'connecting';

  useEffect(() => {
    onCastingChange(casting);
  }, [casting, onCastingChange]);

  if (isTV || !media) {
    return null;
  }

  const togglePlayback = (): void => {
    if (state.kind === 'chromecast') {
      void externalCast.toggleCastPlayback();
    } else if (state.kind === 'dlna') {
      void externalCast.toggleDlnaPlayback();
    }
  };

  const retry = (): void => {
    if (state.kind === 'dlna') {
      void externalCast.discoverDlna();
    } else {
      void externalCast.startCast(media);
    }
  };

  const pickRenderer = (renderer: DlnaRenderer): void => {
    void externalCast.startDlna(renderer, media);
  };

  return (
    <View style={styles.container}>
      <Text style={styles.kicker}>ENVIAR A TV · SOLO CINE LIBRE</Text>

      {!casting && !showDlnaList ? (
        <View style={styles.row}>
          <TvPressable
            style={styles.castBtn}
            onPress={() => void externalCast.startCast(media)}
            disabled={busy}>
            <Text style={styles.castLabel}>Chromecast</Text>
          </TvPressable>
          <TvPressable
            style={styles.dlnaBtn}
            onPress={() => void externalCast.discoverDlna()}
            disabled={busy}>
            <Text style={styles.dlnaLabel}>DLNA</Text>
          </TvPressable>
        </View>
      ) : null}

      {state.phase === 'discovering' ? (
        <View style={styles.statusRow}>
          <ActivityIndicator color={colors.text} />
          <Text style={styles.statusText}>Buscando teles DLNA en tu WiFi…</Text>
        </View>
      ) : null}

      {showDlnaList ? (
        <View style={styles.list}>
          <Text style={styles.listTitle}>Teles DLNA encontradas:</Text>
          {state.renderers.map((renderer) => (
            <TvPressable
              key={renderer.usn}
              style={styles.rendererBtn}
              onPress={() => pickRenderer(renderer)}>
              <Text style={styles.rendererName}>{renderer.name}</Text>
              <Text style={styles.rendererMeta}>
                {[renderer.manufacturer, renderer.modelName].filter(Boolean).join(' · ') ||
                  renderer.address}
              </Text>
            </TvPressable>
          ))}
          <TvPressable
            style={styles.ghostBtn}
            onPress={() => void externalCast.discoverDlna()}>
            <Text style={styles.ghostLabel}>Buscar de nuevo</Text>
          </TvPressable>
        </View>
      ) : null}

      {casting ? (
        <View style={styles.session}>
          <Text style={styles.statusText}>
            {state.phase === 'connecting'
              ? `Conectando con ${state.deviceName ?? 'la TV'}…`
              : state.phase === 'playing'
                ? `Reproduciendo en ${state.deviceName ?? 'la TV'}`
                : `En pausa en ${state.deviceName ?? 'la TV'}`}
          </Text>
          {state.position >= 0 ? (
            <Text style={styles.timeText}>
              {formatClock(state.position)}
              {state.duration > 0 ? ` / ${formatClock(state.duration)}` : ''}
            </Text>
          ) : null}
          <View style={styles.row}>
            {state.phase !== 'connecting' ? (
              <TvPressable style={styles.castBtn} onPress={togglePlayback}>
                <Text style={styles.castLabel}>
                  {state.phase === 'playing' ? 'Pausa' : 'Reproducir'}
                </Text>
              </TvPressable>
            ) : null}
            <TvPressable
              style={styles.disconnectBtn}
              onPress={() => void externalCast.disconnectAll()}>
              <Text style={styles.disconnectLabel}>Desconectar</Text>
            </TvPressable>
          </View>
        </View>
      ) : null}

      {state.phase === 'error' && state.error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{state.error}</Text>
          <TvPressable style={styles.ghostBtn} onPress={retry}>
            <Text style={styles.ghostLabel}>Intentar de nuevo</Text>
          </TvPressable>
        </View>
      ) : null}

      {!casting ? (
        <Text style={styles.hint}>
          Chromecast necesita el mismo WiFi y Google Play services. DLNA funciona en Samsung,
          LG, Sony y Philips. Por DLNA no hay subtítulos. Roku, Fire TV y Apple TV no se pueden
          usar por esta vía.
        </Text>
      ) : null}

      {/* Requisito del SDK de Android: tiene que haber un CastButton
          montado para que showCastDialog() funcione. Puede estar oculto. */}
      <View style={styles.hiddenCastButton} pointerEvents="none">
        <NativeCastButton style={styles.nativeCastButton} tintColor={colors.cyan} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  kicker: {
    color: colors.cyan,
    fontWeight: '800',
    letterSpacing: 2,
    fontSize: 12,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  castBtn: {
    backgroundColor: colors.red,
    borderRadius: 8,
    paddingHorizontal: 18,
    minHeight: 48,
    justifyContent: 'center',
  },
  castLabel: {
    color: colors.white,
    fontWeight: '800',
  },
  dlnaBtn: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 18,
    minHeight: 48,
    justifyContent: 'center',
  },
  dlnaLabel: {
    color: colors.text,
    fontWeight: '800',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  statusText: {
    color: colors.text,
    fontWeight: '700',
  },
  timeText: {
    color: colors.muted,
    fontVariant: ['tabular-nums'],
  },
  session: {
    gap: spacing.sm,
  },
  list: {
    gap: spacing.sm,
  },
  listTitle: {
    color: colors.text,
    fontWeight: '700',
  },
  rendererBtn: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  rendererName: {
    color: colors.text,
    fontWeight: '800',
  },
  rendererMeta: {
    color: colors.muted,
    marginTop: 2,
  },
  disconnectBtn: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 18,
    minHeight: 48,
    justifyContent: 'center',
  },
  disconnectLabel: {
    color: colors.text,
    fontWeight: '800',
  },
  errorBox: {
    backgroundColor: '#2a1215',
    borderWidth: 1,
    borderColor: colors.red,
    borderRadius: 10,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  errorText: {
    color: colors.text,
    lineHeight: 20,
  },
  ghostBtn: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 18,
    minHeight: 48,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  ghostLabel: {
    color: colors.text,
    fontWeight: '700',
  },
  hint: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
  },
  hiddenCastButton: {
    position: 'absolute',
    width: 48,
    height: 48,
    opacity: 0,
  },
  nativeCastButton: {
    width: 48,
    height: 48,
  },
});
