// Pantalla del reproductor: WebView con el embed de video.
// =====================================================================
// ENDURECIMIENTO DEL WEBVIEW — LEER ANTES DE TOCAR
// En el web app, el iframe llevaba `sandbox` y sin eso los embeds
// abrían popunders, se llevaban la página y tomaban la pantalla
// completa al primer toque (pantalla negra, 6 dic 2026). En
// react-native-webview NO EXISTE el atributo `sandbox`, así que el
// blindaje se hace con props y con el filtro de navegación:
//
//  1. allowsFullscreenVideo={false}: el video no puede tomar la
//     pantalla completa por su cuenta (el botón nativo de cerrar
//     siempre queda fuera del WebView y visible).
//  2. setSupportMultipleWindows={false} (Android): bloquea los
//     window.open / popunders del embed.
//  3. onShouldStartLoadWithRequest: solo deja navegar dentro del
//     host del embed en uso (api.moviemaster.lat o unlimplay.com).
//     Cualquier otro destino (ventana, redirección, anuncio) se
//     rechaza con false. `about:blank` se permite (carga inicial).
//     Si un servicio deja de cargar su video por este filtro, pon
//     STRICT_NAVIGATION en false (abajo) y avisa: es el interruptor
//     de emergencia, no un ajuste normal.
//  4. mediaPlaybackRequiresUserAction={false}: el autoplay=1 de
//     MovieMaster funciona con el toque que abrió esta pantalla.
//  5. injectedJavaScript reenvía los eventos mm:time de MovieMaster
//     al puente (window.ReactNativeWebView.postMessage) para pintar
//     la barra de progreso y guardar el minuto. Solo reenvía
//     eventos con type 'mm:time'; no toca nada más de la página.
//  6. Sin enlaces externos de ningún tipo: el video se ve SOLO
//     dentro de la app y la fuente queda oculta. Si un servicio
//     rechaza la reproducción, la única salida es cambiar al otro
//     servicio con el botón de cambio.
//
// QUÉ NO CUBRE (honesto): el WebView no tiene sandbox, así que un
// script del embed dentro de su propio host no se puede distinguir
// de la navegación legítima del reproductor; el filtro es por host,
// no por ruta. El botón nativo "✕ Cerrar video" y el cambio de
// servicio son las salidas de emergencia, igual que en el web.
// La reproducción real en el celular/TV NO está verificada aquí.
// =====================================================================

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewProps } from 'react-native-webview';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/RootNavigator';
import { colors, pct, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { OptionRow } from '../components/WatchControls';
import { buildEmbedUrl, embedHost, serviceById, SERVICES } from '../services/players';
import { fmtTime } from '../services/history';

// react-native-webview 14.0.1 declara `class WebView<P = undefined> extends
// Component<WebViewProps & P>`, así que en JSX las props colapsan a `never`
// (WebViewProps & undefined). Cast solo de tipos: el componente en runtime
// es exactamente el mismo; con P = {} las props vuelven a ser WebViewProps.
const TypedWebView = WebView as unknown as {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- P={} es intencional: restaura WebViewProps (ver arriba)
  new (props: WebViewProps): WebView<{}>;
};

type Props = NativeStackScreenProps<RootStackParamList, 'Player'>;

// Interruptor de emergencia del filtro de navegación (ver arriba).
// true = solo el host del embed. Si un video no carga por el filtro,
// ponlo en false y revisa qué URL estaba bloqueando.
const STRICT_NAVIGATION = true;

// Reenvía los eventos de tiempo de MovieMaster al puente nativo.
// Solo escucha 'message' y solo reenvía type 'mm:time'.
const MM_TIME_FORWARDER = `
(() => {
  try {
    window.addEventListener('message', (e) => {
      try {
        var d = e && e.data;
        if (d && d.type === 'mm:time') {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'mm:time',
            currentTime: d.currentTime || 0,
            duration: d.duration || 0
          }));
        }
      } catch (err) {}
    });
  } catch (err) {}
  return true;
})();
`;

export const PlayerScreen = ({ route, navigation }: Props): React.JSX.Element => {
  const { recordPlayback } = useApp();
  const { item, season, episode } = route.params;
  const [service, setService] = useState(route.params.service);
  const [lang, setLang] = useState(route.params.lang);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [webLoading, setWebLoading] = useState(true);
  const webRef = useRef<WebView | null>(null);
  const lastPositionRef = useRef(0);
  const lastDurationRef = useRef(0);
  const lastSavedRef = useRef(0);

  // Llegar aquí implica que el usuario ya tocó "Reproducir": el
  // embed se construye con autoplay=1 (MovieMaster lo documenta).
  const embedUrl = buildEmbedUrl(service, item, lang, season, episode, true);
  const activeService = serviceById(service);
  const allowedHost = embedHost(service);
  const title =
    item.title + (item.type === 'tv' ? ' — T' + (season || 1) + ' E' + (episode || 1) : '');
  const otherService = SERVICES.find((s) => s.id !== service) || SERVICES[0];

  const saveProgress = useCallback(
    async (pos: number, dur: number): Promise<void> => {
      await recordPlayback({
        id: item.id,
        type: item.type,
        title: item.title,
        poster: item.poster,
        season: item.type === 'tv' ? season : 1,
        episode: item.type === 'tv' ? episode : 1,
        position: Math.floor(pos || 0),
        duration: Math.floor(dur || 0),
        lastWatched: new Date().toISOString(),
      });
    },
    [item, season, episode, recordPlayback],
  );

  // Al cambiar de título o servicio, el progreso empieza de cero.
  useEffect(() => {
    lastPositionRef.current = 0;
    lastDurationRef.current = 0;
    lastSavedRef.current = 0;
    setPosition(0);
    setDuration(0);
    setWebLoading(true);
  }, [item.id, item.type, service, season, episode]);

  // Guarda el minuto cada 15 s de avance (igual que el web).
  const handleTime = useCallback(
    (pos: number, dur: number): void => {
      lastPositionRef.current = pos;
      lastDurationRef.current = dur;
      setPosition(pos);
      setDuration(dur);
      if (pos - lastSavedRef.current >= 15) {
        lastSavedRef.current = pos;
        saveProgress(pos, dur);
      }
    },
    [saveProgress],
  );

  const closePlayer = useCallback((): void => {
    saveProgress(lastPositionRef.current, lastDurationRef.current);
    navigation.goBack();
  }, [saveProgress, navigation]);

  // Filtro de navegación: solo el host del embed (y about:blank).
  // Todo lo demás (popunders, redirecciones, anuncios) se rechaza.
  const shouldStartLoad = useCallback(
    (event: { url: string }): boolean => {
      if (!STRICT_NAVIGATION) {
        return true;
      }
      const url = event.url || '';
      if (url === 'about:blank' || url === '') {
        return true;
      }
      try {
        const host = new URL(url).hostname;
        return host === allowedHost || host.endsWith('.' + allowedHost);
      } catch {
        return false;
      }
    },
    [allowedHost],
  );

  const onMessage = useCallback(
    (event: { nativeEvent: { data: string } }): void => {
      try {
        const data = JSON.parse(event.nativeEvent.data);
        if (data && data.type === 'mm:time') {
          handleTime(Number(data.currentTime) || 0, Number(data.duration) || 0);
        }
      } catch {
        // Mensaje que no es nuestro: se ignora.
      }
    },
    [handleTime],
  );

  const percent = duration > 0 ? Math.min(100, Math.round((position / duration) * 100)) : 0;

  return (
    <View style={styles.container}>
      {/* Encabezado NATIVO, fuera del WebView: siempre visible. */}
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Pressable style={styles.closeBtn} onPress={closePlayer}>
          <Text style={styles.closeLabel}>✕ Cerrar video</Text>
        </Pressable>
      </View>

      <View style={styles.pickers}>
        <OptionRow
          label="Servicio:"
          options={SERVICES.map((s) => ({ value: s.id, label: s.shortLabel }))}
          selected={service}
          onSelect={(v) => setService(String(v))}
        />
        {activeService.warning ? (
          <Text style={styles.warning}>⚠️ {activeService.warning}</Text>
        ) : null}
        <OptionRow
          label="Idioma (MovieMaster):"
          options={[
            { value: 'LAT', label: 'Latino' },
            { value: 'ESP', label: 'Español (España)' },
            { value: 'SUB', label: 'Subtitulado' },
          ]}
          selected={lang}
          onSelect={(v) => setLang(String(v))}
        />
      </View>

      <View style={styles.frameWrap}>
        {webLoading ? (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator color={colors.text} size="large" />
            <Text style={styles.loadingText}>Cargando video…</Text>
          </View>
        ) : null}
        <TypedWebView
          ref={webRef}
          source={{ uri: embedUrl }}
          style={styles.webview}
          javaScriptEnabled
          domStorageEnabled
          allowsFullscreenVideo={false}
          allowsInlineMediaPlayback
          setSupportMultipleWindows={false}
          mediaPlaybackRequiresUserAction={false}
          onShouldStartLoadWithRequest={shouldStartLoad}
          injectedJavaScript={MM_TIME_FORWARDER}
          onMessage={onMessage}
          onLoadEnd={() => setWebLoading(false)}
          onLoadStart={() => setWebLoading(true)}
        />
      </View>

      <View style={styles.progress}>
        <Text style={styles.progressText}>
          {duration > 0 ? fmtTime(position) + ' / ' + fmtTime(duration) : 'Reproduciendo…'}
        </Text>
        <View style={styles.progressBar}>
          <View style={[styles.progressFill, { width: pct(percent) }]} />
        </View>
      </View>

      <View style={styles.controls}>
        <Pressable style={styles.ghostBtn} onPress={() => webRef.current?.reload()}>
          <Text style={styles.ghostLabel}>↻ Recargar</Text>
        </Pressable>
        <Pressable style={styles.ghostBtn} onPress={() => setService(otherService.id)}>
          <Text style={styles.ghostLabel}>Cambiar a {otherService.shortLabel}</Text>
        </Pressable>
        <Pressable style={styles.ghostBtn} onPress={closePlayer}>
          <Text style={styles.ghostLabel}>✕ Cerrar</Text>
        </Pressable>
      </View>

      <Text style={styles.help}>
        ¿El video no carga o se congela? Prueba con el otro servicio. El video se ve solo dentro de
        H!Play.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 8,
  },
  title: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 16,
    flex: 1,
  },
  closeBtn: {
    backgroundColor: colors.red,
    borderRadius: 8,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
  },
  closeLabel: {
    color: colors.white,
    fontWeight: '800',
  },
  pickers: {
    marginTop: 8,
  },
  warning: {
    color: '#ffcc00',
    marginTop: 8,
    lineHeight: 20,
  },
  frameWrap: {
    flex: 1,
    marginTop: 12,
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
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: colors.black,
    zIndex: 1,
  },
  loadingText: {
    color: colors.muted,
  },
  progress: {
    marginTop: 12,
  },
  progressText: {
    color: colors.muted,
    fontSize: 13,
  },
  progressBar: {
    height: 4,
    backgroundColor: colors.border,
    borderRadius: 2,
    marginTop: 6,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.red,
  },
  controls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  ghostBtn: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
  },
  ghostLabel: {
    color: colors.text,
    fontWeight: '700',
  },
  help: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 12,
    lineHeight: 18,
  },
});
