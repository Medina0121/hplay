// Pantalla de tráiler: FACADE (8 dic 2026, v1.5.0).
//
// Antes el WebView del embed de YouTube se montaba al entrar a
// la pantalla: en TV probado por Toon salió el error 150 de
// YouTube ("Error de configuración del reproductor de video":
// el dueño del video no permite incrustarlo) encima de la ficha,
// y el iframe de YouTube consume muchos recursos en un TV box
// de 1 GB. Ahora NO se monta nada al entrar: primero una
// pantalla ligera con el título y un botón grande "Reproducir
// tráiler" (con el foco inicial en TV). Solo al pulsarlo se
// monta el reproductor.
//
// Detección del error 150 (y qué cubre cada vía):
// - La API IFrame de YouTube (vía principal): la página
//   incrustada carga iframe_api y crea un YT.Player con
//   host youtube-nocookie; su onError reporta el código por
//   postMessage (2 = parámetros inválidos, 5 = error del
//   reproductor HTML5, 100 = video no encontrado o privado,
//   101/150 = el dueño no permite incrustarlo). El error 150
//   NO es un error de red, así que onError/onHttpError del
//   WebView no lo ven: por eso hace falta esta vía.
// - onError/onHttpError del WebView (respaldo): cubren fallos
//   de red/DNS y errores HTTP al cargar la página o el script
//   de la API (sin internet, YouTube caído).
// - Temporizador de vigilancia (último respaldo, 15 s): si el
//   reproductor no reporta ni listo ni reproduciendo ni error
//   en ese tiempo (p. ej. la API no cargó o el WebView se quedó
//   colgado), se desmonta y se muestra el mensaje amable.
//   15 s es un compromiso para redes lentas de TV box; si en
//   la práctica tarda más en arrancar, subirlo.
//
// En cualquier fallo NUNCA se muestra la pantalla de error de
// YouTube: se desmonta el WebView y se muestra un mensaje
// amable con Cerrar y Reintentar.
//
// LÍMITE HONESTO: en TV el control remoto no maneja los
// controles de YouTube dentro del WebView; ahí el tráiler se ve
// silenciado y se cierra con el botón Cerrar. En celular los
// controles de YouTube sí se tocan con el dedo.
// PENDIENTE DE VERIFICAR EN TV REAL: que la API IFrame cargue
// y reporte onReady/onError con el host youtube-nocookie en el
// TV box (algunos WebView antiguos de Android TV bloquean el
// script de youtube.com o el postMessage), y que el error 150
// llegue como onError y no como un cuadro de error dentro del
// reproductor sin evento. Si la API no fuera fiable ahí, el
// temporizador + onError/onHttpError siguen cubriendo el resto
// de fallos con el mensaje amable.

import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent, WebViewProps } from 'react-native-webview';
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

// Fases de la pantalla: 'idle' = facade sin reproductor,
// 'player' = WebView montado, 'failed' = fallo con mensaje amable.
type Phase = 'idle' | 'player' | 'failed';

// El reproductor tarda en arrancar en un TV box lento; si en
// 15 s no confirma que está listo o reproduciendo, se da por
// fallido (ver encabezado).
const WATCHDOG_MS = 15000;

export const TrailerScreen = ({ route, navigation }: Props): React.JSX.Element => {
  const { youtubeKey, title } = route.params;
  const [phase, setPhase] = useState<Phase>('idle');
  // Cada intento remonta el WebView desde cero (key): sin esto,
  // Reintentar reutilizaría el reproductor que ya falló.
  const [attempt, setAttempt] = useState(0);
  // ¿El reproductor confirmó que cargó (onReady) o que está
  // reproduciendo (onStateChange PLAYING)? Lo lee el temporizador.
  const confirmedRef = useRef(false);

  // La clave viene de TMDB, pero se sanea igual: va incrustada
  // en el JavaScript de la página del reproductor.
  const safeKey = youtubeKey.replace(/[^A-Za-z0-9_-]/g, '');

  useEffect(() => {
    if (phase !== 'player') {
      return undefined;
    }
    confirmedRef.current = false;
    const timer = setTimeout(() => {
      if (!confirmedRef.current) {
        setPhase('failed');
      }
    }, WATCHDOG_MS);
    return () => clearTimeout(timer);
  }, [phase, attempt]);

  const fail = (): void => {
    setPhase('failed');
  };

  const handleMessage = (event: WebViewMessageEvent): void => {
    let data: { type?: string; code?: number } | null = null;
    try {
      data = JSON.parse(event.nativeEvent.data) as { type?: string; code?: number };
    } catch {
      return;
    }
    if (!data) {
      return;
    }
    if (data.type === 'yt-ready' || data.type === 'yt-playing') {
      confirmedRef.current = true;
      return;
    }
    if (data.type === 'yt-error') {
      // Código 101/150 = el dueño no permite incrustarlo; 100 =
      // no encontrado/privado; 2/5 = error del reproductor.
      // En todos los casos: mensaje amable, nunca el error de
      // YouTube en pantalla.
      fail();
    }
  };

  // Página propia con la API IFrame de YouTube: el reproductor se
  // crea con new YT.Player (host youtube-nocookie) y sus eventos
  // onReady/onStateChange/onError se reenvían por postMessage al
  // puente de React Native. mute() + playVideo() en onReady:
  // el autoplay silenciado es lo que permite que arranque solo.
  const playerHtml =
    '<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">' +
    '<style>html,body{margin:0;padding:0;background:#000;height:100%;overflow:hidden}iframe{width:100%;height:100%;border:0}</style></head>' +
    '<body><div id="player"></div>' +
    '<script>' +
    'var player;' +
    'function onYouTubeIframeAPIReady(){' +
    'player=new YT.Player("player",{' +
    'host:"https://www.youtube-nocookie.com",' +
    'videoId:"' +
    safeKey +
    '",' +
    'playerVars:{autoplay:1,controls:1,rel:0,playsinline:1},' +
    'events:{' +
    'onReady:function(e){window.ReactNativeWebView.postMessage(JSON.stringify({type:"yt-ready"}));e.target.mute();e.target.playVideo();},' +
    'onStateChange:function(e){if(e.data===YT.PlayerState.PLAYING){window.ReactNativeWebView.postMessage(JSON.stringify({type:"yt-playing"}));}},' +
    'onError:function(e){window.ReactNativeWebView.postMessage(JSON.stringify({type:"yt-error",code:e.data}));}' +
    '}});}' +
    '</script>' +
    '<script src="https://www.youtube.com/iframe_api"></script>' +
    '</body></html>';

  const playerMounted = phase === 'player';

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.kicker}>TRÁILER</Text>
          <Text style={styles.title} numberOfLines={2}>
            {title}
          </Text>
        </View>
        <TvPressable style={styles.closeBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.closeLabel}>Cerrar</Text>
        </TvPressable>
      </View>

      {phase === 'failed' ? (
        <View style={styles.center}>
          <Text style={styles.errorTitle}>No se puede reproducir aquí</Text>
          <Text style={styles.errorText}>
            Este tráiler no se puede reproducir aquí (el dueño del video no permite verlo fuera
            de YouTube).
          </Text>
          <View style={styles.centerActions}>
            <TvPressable
              style={styles.retryBtn}
              onPress={() => {
                setAttempt((a) => a + 1);
                setPhase('player');
              }}
              hasTVPreferredFocus>
              <Text style={styles.playLabel}>Reintentar</Text>
            </TvPressable>
            <TvPressable style={styles.closeBtn} onPress={() => navigation.goBack()}>
              <Text style={styles.closeLabel}>Cerrar</Text>
            </TvPressable>
          </View>
        </View>
      ) : playerMounted ? (
        <View style={styles.frame}>
          <TypedWebView
            key={attempt}
            source={{ html: playerHtml }}
            style={styles.webview}
            javaScriptEnabled
            domStorageEnabled
            allowsFullscreenVideo
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            onMessage={handleMessage}
            // Respaldo de red/HTTP: no cubre el error 150 (ver
            // encabezado), pero sí caídas de red o de YouTube.
            onError={fail}
            onHttpError={fail}
          />
        </View>
      ) : (
        <View style={styles.center}>
          <Text style={styles.facadeText}>
            Pulsa reproducir para ver el tráiler de {title}.
          </Text>
          <TvPressable style={styles.playBtn} onPress={() => setPhase('player')} hasTVPreferredFocus>
            <Text style={styles.playLabel}>▶ Reproducir tráiler</Text>
          </TvPressable>
        </View>
      )}

      {playerMounted ? (
        <Text style={styles.note}>
          El tráiler empieza silenciado: actívalo con los controles de YouTube.
        </Text>
      ) : null}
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
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: screenPad,
  },
  facadeText: {
    color: colors.muted,
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 24,
  },
  playBtn: {
    backgroundColor: colors.red,
    borderRadius: 10,
    paddingHorizontal: 28,
    minHeight: 56,
    justifyContent: 'center',
  },
  playLabel: {
    color: colors.white,
    fontWeight: '800',
    fontSize: 17,
  },
  errorTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
  },
  errorText: {
    color: colors.muted,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  centerActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  retryBtn: {
    backgroundColor: colors.red,
    borderRadius: 8,
    paddingHorizontal: 18,
    minHeight: 48,
    justifyContent: 'center',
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
