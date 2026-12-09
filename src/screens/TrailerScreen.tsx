// Pantalla de tráiler: el tráiler de YouTube del título, en un
// WebView con el embed de youtube-nocookie. Empieza silenciado
// (mute=1, necesario para que el autoplay funcione) y el usuario
// lo activa con los controles del propio YouTube.
//
// LÍMITE HONESTO: en TV el control remoto no maneja los controles
// de YouTube dentro del WebView; ahí el tráiler se ve silenciado y
// se cierra con el botón Cerrar (que tiene el foco inicial). En
// celular los controles de YouTube sí se tocan con el dedo.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewProps } from 'react-native-webview';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { colors, screenPad, spacing } from '../theme';
import { TvPressable } from '../components/TvFocus';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootStackParamList, 'Trailer'>;

// react-native-webview 14.0.1 declara `class WebView<P = undefined>`,
// así que en JSX las props colapsan a `never` (ver PlayerView).
// Mismo cast solo de tipos que en PlayerView.
const TypedWebView = WebView as unknown as {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- P={} es intencional: restaura WebViewProps
  new (props: WebViewProps): WebView<{}>;
};

export const TrailerScreen = ({ route, navigation }: Props): React.JSX.Element => {
  const { youtubeKey, title } = route.params;
  const embedUrl =
    'https://www.youtube-nocookie.com/embed/' +
    youtubeKey +
    '?autoplay=1&mute=1&controls=1&rel=0';
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.kicker}>TRÁILER</Text>
          <Text style={styles.title} numberOfLines={2}>
            {title}
          </Text>
        </View>
        <TvPressable style={styles.closeBtn} onPress={() => navigation.goBack()} hasTVPreferredFocus>
          <Text style={styles.closeLabel}>Cerrar</Text>
        </TvPressable>
      </View>
      <View style={styles.frame}>
        <TypedWebView
          source={{ uri: embedUrl }}
          style={styles.webview}
          javaScriptEnabled
          domStorageEnabled
          allowsFullscreenVideo
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
        />
      </View>
      <Text style={styles.note}>
        El tráiler empieza silenciado: actívalo con los controles de YouTube.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: spacing.lg,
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
  frame: {
    flex: 1,
    backgroundColor: colors.black,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    overflow: 'hidden',
  },
  webview: {
    flex: 1,
    backgroundColor: colors.black,
  },
  note: {
    color: colors.muted,
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: screenPad,
    paddingTop: 12,
    lineHeight: 18,
  },
});
