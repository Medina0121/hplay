// Reproductor de video reutilizable: WebView con el embed.
// Se usa de dos formas:
//  - inline (layout="inline") dentro de la ficha de Detalle, debajo
//    de la sinopsis, como en el web (v4): 16:9, sin pantalla aparte.
//  - full (layout="full") en la pantalla Player, a la que se llega
//    desde Inicio (Seguir viendo), Historial y la ficha de TV.
//
// v1.2.0 — PANTALLA COMPLETA REAL EN TV:
// Antes el modo TV "a pantalla completa" seguía siendo un layout
// en columna: encabezado + marco + barra de progreso + botones
// ocupaban altura, así que el video quedaba en ~60% de la
// pantalla. Ahora el WebView es absoluteFill (100% ancho y alto)
// y el encabezado y los controles son un OVERLAY encima del
// video, no parte del layout: el video ocupa el 100% y los
// controles flotan sobre él con fondo semitransparente.
//
// v1.2.0 — RENDIMIENTO:
// Antes cada evento mm:time (varias veces por segundo) hacía
// setState en PlayerView y re-renderizaba TODO, incluido un
// `source` nuevo en cada render ({ html } / { uri } inline),
// lo que forzaba al WebView a trabajar de más y se notaba el
// lag, sobre todo en TV. Ahora: el `source` es useMemo (solo
// cambia al cambiar de servicio/título/idioma), el WebView vive
// en un componente memoizado (EmbedWebView) que no se re-renderiza
// con el progreso, y el progreso solo actualiza estado cuando
// cambia el segundo entero.
//
// v1.3.0 — SIN INTERFAZ DUPLICADA EN TV:
// La foto de Toon (8 dic 2026) mostró el problema: el embed de
// MovieMaster trae su propia portada (título, datos, sinopsis,
// selector de idioma, botón rojo "Cerrar video") y H!Play pintaba
// ENCIMA su encabezado, su progreso y sus botones, siempre
// visibles. Dos interfaces encimadas. Tres arreglos:
//  1. El embed de MovieMaster ahora se carga con skin=minimal
//     (documentado en api.moviemaster.lat/docs): solo el vídeo y
//     un botón central, sin ficha. La doble portada se quita en
//     el origen, no tapándola con overlays.
//  2. Nuestros controles de TV se AUTO-OCULTAN a los 5 s sin
//     tocar el control. Cualquier tecla del control (flechas,
//     OK, reproducir/pausa, menú) los vuelve a mostrar, con el
//     foco en el primer botón (Recargar). Atrás con los controles
//     ocultos los muestra primero; Atrás con los controles
//     visibles cierra el reproductor. Sin esto, si el embed se
//     tragara una tecla, el usuario se quedaría sin forma de
//     recuperar el menú salvo Atrás.
//  3. Sin duplicados permanentes: no hay título, línea de
//     servicio ni advertencia fijos en el overlay. Solo un aviso
//     breve al inicio (título + servidor + advertencia, y el
//     chip de "Continuar desde") que se va a los 5 s o cuando
//     hay evidencia de reproducción. La barra de progreso solo
//     se pinta con datos reales (duration > 0): antes decía
//     "Reproduciendo…" encima de la sinopsis del embed aunque el
//     video no había arrancado. Con duration > 0 queda una línea
//     fina siempre visible abajo aunque los controles estén
//     ocultos.
//  LÍMITE HONESTO: useTVEventHandler escucha las teclas a nivel
//  de la actividad; si el WebView se tragara una tecla en algún
//  TV box, el respaldo es Atrás (muestra los controles). La
//  reproducción real en el celular/TV NO está verificada aquí.
//
// v1.3.0 — MODO AUTO DE SERVIDORES:
// Los tres servicios se llaman ahora "Servidor 1/2/3" (son lo
// mismo de antes: MovieMaster, UnLimPlay, VidSrc). En modo Auto
// (por defecto) la app empieza por el último servidor que
// funcionó para ese título (memoria en AsyncStorage, ver
// services/servers.ts) y, si un servidor no arranca en 15 s, cambia
// SOLA al siguiente no probado y avisa. Si se acaban los 3,
// muestra el error con botón Recargar. Elegir un servidor a mano
// pasa a modo manual y detiene el auto-cambio; el botón Auto lo
// vuelve a activar.
//  Evidencia de "arrancó": en MovieMaster, el primer mm:time con
//  currentTime > 0 o duration > 0. En UnLimPlay y VidSrc NO hay
//  eventos de progreso: que su página cargue sin error se toma
//  como arranque (señal débil, documentada como tal).
//  Paro a mitad (solo MovieMaster): si ya reproducía y pasan 10 s
//  sin mm:time, se avisa con botón "Cambiar de servidor". NO se
//  cambia solo a mitad: un video en pausa tampoco manda mm:time,
//  así que no se puede distinguir pausa de congelamiento desde
//  fuera del embed.
//  NO se inventa una lista de servidores internos de cada
//  servicio: esa lista solo vive dentro de su propio reproductor
//  y ningún servicio publica una API para sacarla ni para medir
//  antes de reproducir cuál va más rápido. "El mejor" aquí es el
//  último que arrancó para ese título, nada más.
//
// v1.3.0 — REANUDAR DONDE SE QUEDÓ (HONESTO):
// La posición guardada (Continuar viendo) llega como
// initialPosition y se muestra en un chip ("Continuar desde
// 42:10"). PERO MovieMaster NO documenta ningún parámetro de
// tiempo inicial o seek en su URL (parámetros documentados en
// api.moviemaster.lat/docs: skin, color, lang, autoplay, info;
// verificado 8 dic 2026), y UnLimPlay/VidSrc tampoco. Así que el
// reproductor empieza desde el inicio y el chip lo dice claro:
// "el reproductor empieza desde el inicio; usa su barra para
// saltar al minuto". No se inventa ningún parámetro de URL ni se
// finge que reanuda.
//
// v1.3.0 — SIN "ABRIR FUERA DE LA APP":
// Toon lo pidió: la app existe para ver el contenido dentro de
// ella. El botón se quitó en TV y en celular, junto con
// openExternal y su manejo de error. La salida cuando un
// servidor se traba es ahora el modo Auto / cambiar de servidor
// dentro de la app. (Además MovieMaster se niega a reproducir
// como página suelta, así que ese botón muchas veces ni
// funcionaba.)
// =====================================================================
// ENDURECIMIENTO DEL WEBVIEW — LEER ANTES DE TOCAR
// En el web app, el iframe llevaba `sandbox` y sin eso los embeds
// abrían popunders, se llevaban la página y tomaban la pantalla
// completa al primer toque (pantalla negra, 6 dic 2026). En
// react-native-webview NO EXISTE el atributo `sandbox`, así que el
// blindaje se hace con props y con el filtro de navegación:
//
//  1. allowsFullscreenVideo={true}: el botón de pantalla completa
//     del propio reproductor sí funciona (Arturo lo pidió 6 dic
//     2026). La pantalla completa solo se abre con ese botón
//     explícito: el sandbox, el filtro de host y
//     setSupportMultipleWindows={false} siguen bloqueando que el
//     embed tome la pantalla o abra ventanas al primer toque (eso
//     fue lo que causó la pantalla negra el 6 dic). Cuando el video
//     está en pantalla completa, el botón nativo de cerrar queda
//     oculto (está fuera del WebView): se sale con el botón del
//     reproductor o con Atrás. Si vuelve la pantalla negra al entrar
//     a pantalla completa, revertir esto a false.
//  2. setSupportMultipleWindows={false} (Android): bloquea los
//     window.open / popunders del embed.
//  3. onShouldStartLoadWithRequest: solo deja navegar dentro del
//     host del embed en uso (api.moviemaster.lat, unlimplay.com o
//     vidsrc.cc). Cualquier otro destino (ventana, redirección,
//     anuncio) se rechaza con false. `about:blank` se permite
//     (carga inicial). Si un servicio deja de cargar su video por
//     este filtro, pon STRICT_NAVIGATION en false (abajo) y avisa:
//     es el interruptor de emergencia, no un ajuste normal.
//  4. mediaPlaybackRequiresUserAction={false}: el autoplay=1 de
//     MovieMaster funciona con el toque que abrió el reproductor.
//  5. injectedJavaScript reenvía los eventos mm:time de MovieMaster
//     al puente (window.ReactNativeWebView.postMessage) para pintar
//     la barra de progreso y guardar el minuto. Solo reenvía
//     eventos con type 'mm:time'; no toca nada más de la página.
//     Corre en el documento principal del WebView: con VidSrc y
//     UnLimPlay es el propio embed; con MovieMaster es la página
//     local que lo incrusta (ver punto 6), a la que el iframe le
//     postea sus eventos como a su padre.
//  6. MovieMaster se niega a reproducir si su URL se carga como
//     documento principal ("Este reproductor solo funciona
//     incrustado", visto en el celular 6 dic 2026): en un WebView
//     el embed ES el documento principal, así que para MovieMaster
//     se carga una página local (buildFramedEmbedHtml) que lo
//     incrusta en un <iframe> con el mismo sandbox del web app.
//     UnLimPlay y VidSrc cargan directo: ahí sí funciona.
//
// QUÉ NO CUBRE (honesto): el WebView no tiene sandbox, así que un
// script del embed dentro de su propio host no se puede distinguir
// de la navegación legítima del reproductor; el filtro es por host,
// no por ruta. El botón nativo "Cerrar video" y el cambio de
// servidor son las salidas de emergencia, igual que en el web.
// La reproducción real en el celular/TV NO está verificada aquí.
// =====================================================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  View,
  useTVEventHandler,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import type { WebViewProps } from 'react-native-webview';
import type { TitleItem } from '../types';
import { colors, isTV, pct, screenPad, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { OptionRow } from './WatchControls';
import { TvPressable } from './TvFocus';
import {
  buildEmbedUrl,
  buildFramedEmbedHtml,
  embedHost,
  LANGS,
  MOVIEMASTER,
  needsFramedEmbed,
  nextServiceId,
  serviceById,
  SERVICES,
} from '../services/players';
import {
  getFailedServersForTitle,
  getLastGoodServer,
  loadFailedServerMap,
  loadLastGoodMap,
  markServerFailed,
  saveLastGoodServer,
  titleServerKey,
} from '../services/servers';
import type { FailedServerMap, LastGoodMap } from '../services/servers';
import { applyTitlePref, getTitlePref } from '../services/titlePrefs';
import { fmtTime } from '../services/history';

// react-native-webview 14.0.1 declara `class WebView<P = undefined> extends
// Component<WebViewProps & P>`, así que en JSX las props colapsan a `never`
// (WebViewProps & undefined). Cast solo de tipos: el componente en runtime
// es exactamente el mismo; con P = {} las props vuelven a ser WebViewProps.
const TypedWebView = WebView as unknown as {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- P={} es intencional: restaura WebViewProps (ver arriba)
  new (props: WebViewProps): WebView<{}>;
};

export interface PlayerViewProps {
  item: TitleItem;
  season: number;
  episode: number;
  initialService: string;
  initialLang: string;
  layout: 'inline' | 'full';
  onClose: () => void;
  /** Minuto guardado de "Continuar viendo" (0 = desde el inicio). */
  initialPosition?: number;
}

// Interruptor de emergencia del filtro de navegación (ver arriba).
// true = solo el host del embed. Si un video no carga por el filtro,
// ponlo en false y revisa qué URL estaba bloqueando.
const STRICT_NAVIGATION = true;

// Segundos sin arranque antes de que el modo Auto cambie solo de
// servidor, y segundos sin mm:time antes de avisar de paro.
const AUTO_SWITCH_SECONDS = 15;
const STALL_SECONDS = 10;
// Segundos sin tocar el control antes de ocultar la interfaz de TV.
const HIDE_CONTROLS_SECONDS = 5;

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

interface EmbedWebViewProps {
  source: { html: string } | { uri: string };
  allowedHost: string;
  onLoadStart: () => void;
  onLoadEnd: () => void;
  onError: () => void;
  onMessage: (event: { nativeEvent: { data: string } }) => void;
  webRef: React.RefObject<WebView | null>;
}

// El WebView, memoizado: solo se re-renderiza si cambia su source
// o el host permitido. El progreso del video (que cambia cada
// segundo) ya NO lo re-renderiza: ese era el lag al reproducir.
const EmbedWebView = React.memo(
  ({ source, allowedHost, onLoadStart, onLoadEnd, onError, onMessage, webRef }: EmbedWebViewProps): React.JSX.Element => {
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
    return (
      <TypedWebView
        ref={webRef}
        source={source}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        cacheEnabled
        cacheMode="LOAD_CACHE_ELSE_NETWORK"
        androidLayerType="hardware"
        allowsFullscreenVideo
        allowsInlineMediaPlayback
        setSupportMultipleWindows={false}
        mediaPlaybackRequiresUserAction={false}
        onShouldStartLoadWithRequest={shouldStartLoad}
        injectedJavaScript={MM_TIME_FORWARDER}
        onMessage={onMessage}
        onLoadEnd={onLoadEnd}
        onLoadStart={onLoadStart}
        onError={onError}
        onHttpError={onError}
      />
    );
  },
);

EmbedWebView.displayName = 'EmbedWebView';

// Barra de progreso, memoizada: solo re-renderiza cuando cambia
// el segundo o la duración, no con cada evento del reproductor.
// Sin datos reales (duration 0) no pinta nada: antes decía
// "Reproduciendo…" encima de la portada del embed aunque el video
// no había arrancado (v1.3.0).
const ProgressBar = React.memo(
  ({ position, duration }: { position: number; duration: number }): React.JSX.Element | null => {
    if (duration <= 0) {
      return null;
    }
    const percent = Math.min(100, Math.round((position / duration) * 100));
    return (
      <View style={styles.progress}>
        <Text style={styles.progressText}>{fmtTime(position) + ' / ' + fmtTime(duration)}</Text>
        <View style={styles.progressBar}>
          <View style={[styles.progressFill, { width: pct(percent) }]} />
        </View>
      </View>
    );
  },
);

ProgressBar.displayName = 'ProgressBar';

// Línea fina de progreso, siempre visible abajo en TV aunque los
// controles estén ocultos (solo con datos reales, duration > 0).
const ThinProgress = React.memo(
  ({ position, duration }: { position: number; duration: number }): React.JSX.Element | null => {
    if (duration <= 0) {
      return null;
    }
    const percent = Math.min(100, Math.round((position / duration) * 100));
    return (
      <View style={styles.tvThinProgress} pointerEvents="none">
        <View style={[styles.tvThinFill, { width: pct(percent) }]} />
      </View>
    );
  },
);

ThinProgress.displayName = 'ThinProgress';

export const PlayerView = ({
  item,
  season,
  episode,
  initialService,
  initialLang,
  layout,
  onClose,
  initialPosition = 0,
}: PlayerViewProps): React.JSX.Element => {
  const { recordPlayback } = useApp();
  const [service, setService] = useState(initialService);
  const [lang, setLang] = useState(initialLang);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [webLoading, setWebLoading] = useState(true);
  const [webError, setWebError] = useState(false);
  const [webSlow, setWebSlow] = useState(false);
  // Modo Auto de servidores (v1.3.0): true = la app elige y cambia
  // sola si un servidor no arranca. Elegir un servidor a mano lo
  // apaga; el botón Auto lo vuelve a encender.
  const [autoMode, setAutoMode] = useState(true);
  const [hasEvidence, setHasEvidence] = useState(false);
  const [autoNotice, setAutoNotice] = useState<string | null>(null);
  const [allFailed, setAllFailed] = useState(false);
  const [stalled, setStalled] = useState(false);
  // "No funciona" (v1.4.0, Fase 3): confirmación breve tras marcar
  // el servicio actual como fallido para este título.
  const [failedNotice, setFailedNotice] = useState<string | null>(null);
  // Interfaz de TV (v1.3.0): visible al inicio, se oculta sola.
  const [controlsVisible, setControlsVisible] = useState(true);
  const [showIntro, setShowIntro] = useState(true);
  const webRef = useRef<WebView | null>(null);
  const positionRef = useRef(0);
  const durationRef = useRef(0);
  // Solo para espaciar los guardados (cada 15 s): no es estado
  // de render, así que vive en un ref. Se reinicia cuando el
  // progreso vuelve a 0 (ver handleTime).
  const lastSavedRef = useRef(0);
  // Espejos para usar el valor actual dentro de temporizadores y
  // manejadores estables sin re-suscribir efectos.
  const serviceRef = useRef(service);
  const autoModeRef = useRef(autoMode);
  const hasEvidenceRef = useRef(hasEvidence);
  const controlsVisibleRef = useRef(controlsVisible);
  const stalledRef = useRef(stalled);
  const lastMmTimeRef = useRef(0);
  // Servidores ya probados en esta sesión para este título.
  const triedRef = useRef<Set<string>>(new Set([initialService]));
  const lastGoodMapRef = useRef<LastGoodMap>({});
  // Servidores marcados como fallidos para este título (Fase 3):
  // el modo Auto los salta y nunca se guardan como último bueno.
  const failedMapRef = useRef<FailedServerMap>({});
  const failedRef = useRef<Set<string>>(new Set());
  const initialServiceRef = useRef(initialService);

  // Pantalla completa de TV: el WebView llena la pantalla (sin
  // sidebar ni header encima: Player es pantalla del stack).
  // El encabezado y los controles son OVERLAY (absolute, encima
  // del video), no filas del layout: el video ocupa el 100%.
  const tvFull = layout === 'full' && isTV;

  // Llegar aquí implica que el usuario ya tocó "Reproducir": el
  // embed se construye con autoplay=1 (MovieMaster lo documenta).
  const embedUrl = buildEmbedUrl(service, item, lang, season, episode, true);
  const framed = needsFramedEmbed(service);
  // useMemo: el source NO se reconstruye en cada render (antes
  // era un objeto nuevo por render y el WebView sufría con cada
  // actualización de progreso). Solo cambia de verdad al cambiar
  // de servicio, título, idioma o episodio.
  const source = useMemo(
    () => (framed ? { html: buildFramedEmbedHtml(embedUrl) } : { uri: embedUrl }),
    [framed, embedUrl],
  );
  const activeService = serviceById(service);
  const allowedHost = embedHost(service);
  const title =
    item.title + (item.type === 'tv' ? ' — T' + (season || 1) + ' E' + (episode || 1) : '');
  const langLabel = (LANGS.find((l) => l.value === lang) || LANGS[0]).label;
  // La posición guardada no cambia mientras el reproductor está
  // montado: se lee del prop, no de un ref (el lint prohíbe leer
  // refs durante el render).
  const resumePosition = initialPosition;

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

  // Al cambiar de título, servicio, temporada o episodio, el
  // progreso empieza de cero. Se hace ajustando el estado DURANTE
  // el render (patrón documentado de React para "props que
  // cambian"), no en un useEffect: el lint prohíbe setState
  // síncrono dentro de efectos y aquí no hay efecto que
  // sincronizar con nada externo, solo reiniciar estado local.
  const resetKey = item.id + ':' + item.type + ':' + service + ':' + season + ':' + episode;
  const [prevResetKey, setPrevResetKey] = useState(resetKey);
  if (prevResetKey !== resetKey) {
    setPrevResetKey(resetKey);
    setPosition(0);
    setDuration(0);
    setWebLoading(true);
    setWebError(false);
    setWebSlow(false);
  }

  // Espejos del progreso y del estado para closePlayer, el
  // temporizador de auto-cambio y el detector de paro: así esos
  // manejadores no cambian cada segundo y los efectos no se
  // re-suscriben.
  useEffect(() => {
    positionRef.current = position;
    durationRef.current = duration;
  }, [position, duration]);
  useEffect(() => {
    serviceRef.current = service;
  }, [service]);
  useEffect(() => {
    autoModeRef.current = autoMode;
  }, [autoMode]);
  useEffect(() => {
    hasEvidenceRef.current = hasEvidence;
  }, [hasEvidence]);
  useEffect(() => {
    controlsVisibleRef.current = controlsVisible;
  }, [controlsVisible]);
  useEffect(() => {
    stalledRef.current = stalled;
  }, [stalled]);

  // Memoria del último servidor bueno (v1.3.0): al abrir, si hay
  // uno guardado para este título y no es el inicial, se usa ese.
  // Es una promesa, no un setState síncrono en el efecto.
  // Fase 3: el último bueno NO se usa si está marcado como
  // fallido para este título, y si el inicial también está marcado
  // se empieza por el primer servidor no marcado. Además, si la
  // preferencia guardada de este título dice subtítulos y el
  // servicio efectivo es MovieMaster, se abre con SUB (el
  // "subtítulo" es el idioma SUB de MovieMaster: ningún servicio
  // documenta un parámetro de subtítulos por URL).
  useEffect(() => {
    let cancelled = false;
    Promise.all([loadLastGoodMap(), loadFailedServerMap()]).then(([map, failedMap]) => {
      if (cancelled) {
        return;
      }
      lastGoodMapRef.current = map;
      failedMapRef.current = failedMap;
      const key = titleServerKey(item, season, episode);
      const failed = getFailedServersForTitle(failedMap, key);
      failedRef.current = failed;
      const last = getLastGoodServer(map, key);
      let effective = initialServiceRef.current;
      if (last && last !== initialServiceRef.current && !failed.has(last)) {
        effective = last;
      } else if (failed.has(effective)) {
        effective =
          SERVICES.find((s) => !failed.has(s.id))?.id || initialServiceRef.current;
      }
      if (effective !== initialServiceRef.current) {
        triedRef.current = new Set([effective]);
        setService(effective);
      }
      if (effective === MOVIEMASTER) {
        getTitlePref(item.type, item.id)
          .then((pref) => {
            if (!cancelled && pref && pref.subtitles) {
              setLang('SUB');
            }
          })
          .catch(() => {
            // Sin preferencia guardada: queda el idioma inicial.
          });
      }
    });
    return () => {
      cancelled = true;
    };
    // Solo al montar: el título no cambia sin desmontar el
    // reproductor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Aviso breve del inicio (título + servidor + advertencia): se
  // va a los 5 s o en cuanto hay evidencia de reproducción.
  useEffect(() => {
    const timer = setTimeout(() => setShowIntro(false), 5000);
    return () => clearTimeout(timer);
  }, []);

  // Auto-ocultar los controles de TV: 5 s sin tocar el control.
  useEffect(() => {
    if (!tvFull || !controlsVisible) {
      return undefined;
    }
    const timer = setTimeout(
      () => setControlsVisible(false),
      HIDE_CONTROLS_SECONDS * 1000,
    );
    return () => clearTimeout(timer);
  }, [tvFull, controlsVisible]);

  // Si el video tarda más de 20 s en cargar, avisar (no quedarse
  // en "Cargando video…" para siempre): en TV es la señal de
  // cambiar de servidor.
  useEffect(() => {
    if (!webLoading) {
      return undefined;
    }
    const timer = setTimeout(() => setWebSlow(true), 20000);
    return () => clearTimeout(timer);
  }, [webLoading]);

  // Cambiar de servidor (manual o automático). Resetea la
  // evidencia, el aviso de paro y el aviso de auto-cambio; el
  // progreso y la carga se reinician por el resetKey de arriba.
  const changeService = useCallback((nextId: string, notice: string | null): void => {
    setHasEvidence(false);
    hasEvidenceRef.current = false;
    setStalled(false);
    stalledRef.current = false;
    setAutoNotice(notice);
    setFailedNotice(null);
    setAllFailed(false);
    setService(nextId);
    serviceRef.current = nextId;
  }, []);

  // Siguiente servidor no probado en esta sesión (modo Auto).
  // null = ya se probaron los 3. Fase 3: también se saltan los
  // marcados como fallidos para este título.
  const nextUntriedService = useCallback((current: string): string | null => {
    const tried = triedRef.current;
    const failed = failedRef.current;
    const order = SERVICES.map((s) => s.id);
    const start = order.indexOf(current);
    for (let step = 1; step <= order.length; step += 1) {
      const candidate = order[(start + step) % order.length];
      if (!tried.has(candidate) && !failed.has(candidate)) {
        return candidate;
      }
    }
    return null;
  }, []);

  // El auto-cambio solo: lo usa el temporizador y el error de carga.
  const autoSwitchFrom = useCallback(
    (current: string): void => {
      if (!autoModeRef.current || hasEvidenceRef.current) {
        return;
      }
      triedRef.current.add(current);
      const next = nextUntriedService(current);
      if (!next) {
        setAllFailed(true);
        setAutoNotice(null);
        return;
      }
      changeService(
        next,
        serviceById(current).shortLabel +
          ' no arrancó, probando con ' +
          serviceById(next).shortLabel +
          '…',
      );
    },
    [changeService, nextUntriedService],
  );

  // Temporizador de auto-cambio (v1.3.0): si en 15 s no hay
  // evidencia de reproducción y sigue el modo Auto, se cambia
  // solo al siguiente servidor no probado.
  useEffect(() => {
    if (!autoMode || hasEvidence || allFailed) {
      return undefined;
    }
    const timer = setTimeout(() => autoSwitchFrom(serviceRef.current), AUTO_SWITCH_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [service, autoMode, hasEvidence, allFailed, autoSwitchFrom]);

  // Detector de paro (v1.3.0, solo MovieMaster): si ya reproducía
  // y pasan 10 s sin mm:time, se avisa con botón para cambiar de
  // servidor. NO se cambia solo: un video en pausa tampoco manda
  // mm:time y desde fuera del embed no se distingue pausa de
  // congelamiento.
  useEffect(() => {
    if (service !== MOVIEMASTER || !hasEvidence) {
      return undefined;
    }
    const id = setInterval(() => {
      if (Date.now() - lastMmTimeRef.current > STALL_SECONDS * 1000) {
        if (!stalledRef.current) {
          stalledRef.current = true;
          setStalled(true);
          setControlsVisible(true);
        }
      } else if (stalledRef.current) {
        stalledRef.current = false;
        setStalled(false);
      }
    }, 2000);
    return () => clearInterval(id);
  }, [service, hasEvidence]);

  // Evidencia de que el video arrancó: se guarda el servidor como
  // último bueno para este título y se apagan los temporizadores
  // de auto-cambio y el aviso del inicio. Fase 3: un servidor
  // marcado como fallido NUNCA se registra como último bueno.
  const markEvidence = useCallback((): void => {
    if (hasEvidenceRef.current) {
      return;
    }
    hasEvidenceRef.current = true;
    setHasEvidence(true);
    setShowIntro(false);
    setAutoNotice(null);
    const key = titleServerKey(item, season, episode);
    const current = serviceRef.current;
    if (failedRef.current.has(current)) {
      return;
    }
    void saveLastGoodServer(lastGoodMapRef.current, key, current).then((map) => {
      lastGoodMapRef.current = map;
    });
  }, [item, season, episode]);

  // Guarda el minuto cada 15 s de avance (igual que el web).
  // Solo actualiza el estado cuando cambia el segundo entero:
  // los eventos mm:time llegan varias veces por segundo y cada
  // setState re-renderizaba todo el reproductor (lag en TV).
  const handleTime = useCallback(
    (pos: number, dur: number): void => {
      const posSec = Math.floor(pos || 0);
      const durSec = Math.floor(dur || 0);
      if (posSec === 0) {
        lastSavedRef.current = 0;
      }
      lastMmTimeRef.current = Date.now();
      if (pos > 0 || dur > 0) {
        markEvidence();
      }
      setPosition((prev) => (prev === posSec ? prev : posSec));
      setDuration((prev) => (prev === durSec ? prev : durSec));
      if (pos - lastSavedRef.current >= 15) {
        lastSavedRef.current = pos;
        saveProgress(pos, dur);
      }
    },
    [markEvidence, saveProgress],
  );

  const closePlayer = useCallback((): void => {
    saveProgress(positionRef.current, durationRef.current);
    onClose();
  }, [saveProgress, onClose]);

  // Cualquier tecla del control en TV fullscreen muestra los
  // controles (useTVEventHandler existe en react-native-tvos
  // 0.88.1, verificado en node_modules; eventType es string:
  // 'up'/'down'/'left'/'right'/'select'/'playPause'/...). No se
  // filtra por tecla: cualquier tecla vale para revelar el menú.
  // Si el embed se tragara una tecla en algún TV box, el respaldo
  // es Atrás (ver BackHandler abajo). En celular no llegan eventos
  // de TV y el manejador no hace nada.
  useTVEventHandler(
    useCallback((): void => {
      if (layout === 'full' && isTV) {
        setControlsVisible(true);
      }
    }, [layout]),
  );

  // Atrás del sistema (botón Atrás de Android / del control de TV).
  // Con los controles ocultos, Atrás los muestra primero (así
  // siempre hay forma de recuperar el menú); con los controles
  // visibles, cierra el reproductor y guarda el minuto.
  useEffect(() => {
    if (layout !== 'full') {
      return undefined;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isTV && !controlsVisibleRef.current) {
        setControlsVisible(true);
        return true;
      }
      closePlayer();
      return true;
    });
    return () => sub.remove();
  }, [layout, closePlayer]);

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

  // Cambiar de idioma (Fase 3): se guarda la preferencia de este
  // título. "Subtítulos" aquí significa idioma SUB de MovieMaster:
  // ningún servicio documenta un parámetro de subtítulos por URL,
  // así que esto es memoria de preferencia, no un parámetro del
  // embed (ver titlePrefs.ts).
  const changeLang = useCallback(
    (next: string): void => {
      setLang(next);
      void applyTitlePref(item.type, item.id, {
        lang: next,
        subtitles: next === 'SUB',
      });
    },
    [item],
  );

  const cycleLang = useCallback((): void => {
    const i = LANGS.findIndex((l) => l.value === lang);
    changeLang(LANGS[(i + 1) % LANGS.length].value);
  }, [lang, changeLang]);

  // Elegir un servidor a mano: pasa a modo manual y detiene el
  // auto-cambio.
  const selectServiceManual = useCallback(
    (id: string): void => {
      setAutoMode(false);
      autoModeRef.current = false;
      triedRef.current = new Set([id]);
      changeService(id, null);
    },
    [changeService],
  );

  // Volver a activar el modo Auto: se olvidan los servidores
  // probados y el temporizador de auto-cambio vuelve a correr.
  const enableAuto = useCallback((): void => {
    triedRef.current = new Set([serviceRef.current]);
    setAllFailed(false);
    setAutoMode(true);
    autoModeRef.current = true;
  }, []);

  // Reintentar tras fallar los 3 servidores: se olvidan los
  // probados y se empieza de nuevo por el primero no marcado como
  // fallido (Fase 3).
  const retryAll = useCallback((): void => {
    const first =
      SERVICES.find((s) => !failedRef.current.has(s.id))?.id || SERVICES[0].id;
    triedRef.current = new Set([first]);
    setAllFailed(false);
    setAutoNotice(null);
    changeService(first, null);
  }, [changeService]);

  // "No funciona" (Fase 3): marca el servicio actual como fallido
  // para este título, 7 días. En modo Auto se cambia solo al
  // siguiente no probado y no marcado; en manual se queda y el
  // usuario elige. El aviso se quita al cambiar de servidor.
  const markCurrentFailed = useCallback((): void => {
    const key = titleServerKey(item, season, episode);
    const current = serviceRef.current;
    const label = serviceById(current).shortLabel;
    failedRef.current = new Set([...failedRef.current, current]);
    void markServerFailed(failedMapRef.current, key, current).then((map) => {
      failedMapRef.current = map;
    });
    setFailedNotice(
      'Marcado: no se probará ' +
        label +
        ' en ' +
        (item.type === 'tv' ? 'este episodio' : 'esta película') +
        ' por 7 días.',
    );
    if (autoModeRef.current) {
      autoSwitchFrom(current);
    }
  }, [item, season, episode, autoSwitchFrom]);

  // Carga del embed: en UnLimPlay y VidSrc no hay eventos de
  // progreso, así que que la página cargue sin error se toma como
  // arranque (señal débil, ver el encabezado). En MovieMaster la
  // evidencia real llega con el primer mm:time.
  const handleLoadEnd = useCallback((): void => {
    setWebLoading(false);
    if (serviceRef.current !== MOVIEMASTER) {
      markEvidence();
    }
  }, [markEvidence]);

  // Error de carga: en modo Auto se cambia solo al siguiente
  // servidor no probado; en manual se muestra el error.
  const handleWebError = useCallback((): void => {
    setWebError(true);
    if (autoModeRef.current && !hasEvidenceRef.current) {
      autoSwitchFrom(serviceRef.current);
    }
  }, [autoSwitchFrom]);

  if (tvFull) {
    return (
      <View style={styles.tvFullContainer}>
        <View style={styles.tvFullFrame}>
          {webLoading ? (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator color={colors.text} size="large" />
              <Text style={styles.loadingText}>Cargando video…</Text>
              {webSlow ? (
                <Text style={styles.loadingText}>
                  Tarda mucho: prueba con otro servidor (botones Servidor abajo).
                </Text>
              ) : null}
            </View>
          ) : null}
          {webError && !allFailed ? (
            <View style={styles.loadingOverlay}>
              <Text style={styles.loadingText}>
                Este servidor no cargó el video. Prueba con otro servidor.
              </Text>
            </View>
          ) : null}
          {allFailed ? (
            <View style={styles.loadingOverlay}>
              <Text style={styles.loadingText}>
                Ningún servidor arrancó este video. Revisa tu conexión e inténtalo de nuevo.
              </Text>
              <TvPressable style={styles.ghostBtn} onPress={retryAll} hasTVPreferredFocus>
                <View style={styles.btnContent}>
                  <Ionicons name="refresh" size={18} color={colors.text} />
                  <Text style={styles.ghostLabel}>Reintentar</Text>
                </View>
              </TvPressable>
            </View>
          ) : null}
          <EmbedWebView
            source={source}
            allowedHost={allowedHost}
            onLoadStart={() => setWebLoading(true)}
            onLoadEnd={handleLoadEnd}
            onError={handleWebError}
            onMessage={onMessage}
            webRef={webRef}
          />
        </View>

        {/* Aviso breve del inicio: título + servidor + advertencia.
            Se va a los 5 s o al haber evidencia de reproducción.
            pointerEvents none: no roba el foco del control. */}
        {showIntro && !allFailed ? (
          <View style={styles.tvIntro} pointerEvents="none">
            <Text style={styles.tvIntroTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.tvIntroLine}>
              {activeService.label}
              {service === MOVIEMASTER ? ' · ' + langLabel : ''}
            </Text>
            {activeService.warning ? (
              <Text style={styles.tvIntroWarning}>{activeService.warning}</Text>
            ) : null}
            {resumePosition > 0 ? (
              <Text style={styles.tvIntroResume}>
                Continuar desde {fmtTime(resumePosition)} — el reproductor empieza desde el
                inicio; usa su barra para saltar al minuto.
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* Encabezado flotante: solo el botón de cerrar, sin título
            duplicado. Solo visible con los controles. */}
        {controlsVisible && !allFailed ? (
          <View style={styles.tvFullHeader} pointerEvents="box-none">
            <View style={styles.tvHeaderSpacer} />
            <TvPressable style={styles.closeBtn} onPress={closePlayer}>
              <View style={styles.btnContent}>
                <Ionicons name="close" size={18} color={colors.white} />
                <Text style={styles.closeLabel}>Cerrar video</Text>
              </View>
            </TvPressable>
          </View>
        ) : null}

        {/* Línea fina de progreso siempre visible abajo cuando hay
            datos reales, aunque los controles estén ocultos. */}
        {!controlsVisible ? <ThinProgress position={position} duration={duration} /> : null}

        {/* Controles flotantes abajo: solo visibles al pedirlos.
            Se montan de nuevo cada vez que aparecen, así el primer
            botón (Recargar) toma el foco con hasTVPreferredFocus. */}
        {controlsVisible && !allFailed ? (
          <View style={styles.tvFullBottom}>
            {autoNotice ? <Text style={styles.tvAutoNotice}>{autoNotice}</Text> : null}
            {failedNotice ? <Text style={styles.tvAutoNotice}>{failedNotice}</Text> : null}
            {stalled ? (
              <View style={styles.tvStallRow}>
                <Ionicons name="warning" size={16} color="#ffcc00" />
                <Text style={styles.warning}>
                  El video no avanza: puede estar congelado (o en pausa). Si se quedó parado,
                  cambia de servidor.
                </Text>
                <TvPressable
                  style={styles.ghostBtn}
                  onPress={() => {
                    triedRef.current.add(serviceRef.current);
                    selectServiceManual(nextServiceId(serviceRef.current));
                  }}>
                  <Text style={styles.ghostLabel}>Cambiar de servidor</Text>
                </TvPressable>
              </View>
            ) : null}
            <ProgressBar position={position} duration={duration} />
            <View style={styles.controls}>
              <TvPressable
                style={styles.ghostBtn}
                onPress={() => webRef.current?.reload()}
                hasTVPreferredFocus>
                <View style={styles.btnContent}>
                  <Ionicons name="refresh" size={18} color={colors.text} />
                  <Text style={styles.ghostLabel}>Recargar</Text>
                </View>
              </TvPressable>
              {SERVICES.map((s, index) => {
                const active = s.id === service;
                return (
                  <TvPressable
                    key={s.id}
                    style={[styles.ghostBtn, active && styles.serverBtnActive]}
                    onPress={() => selectServiceManual(s.id)}>
                    <Text style={[styles.ghostLabel, active && styles.serverLabelActive]}>
                      Servidor {index + 1}
                    </Text>
                  </TvPressable>
                );
              })}
              <TvPressable
                style={[styles.ghostBtn, autoMode && styles.serverBtnActive]}
                onPress={() => {
                  if (autoMode) {
                    setAutoMode(false);
                    autoModeRef.current = false;
                  } else {
                    enableAuto();
                  }
                }}>
                <Text style={[styles.ghostLabel, autoMode && styles.serverLabelActive]}>
                  Auto: {autoMode ? 'sí' : 'no'}
                </Text>
              </TvPressable>
              {service === MOVIEMASTER ? (
                <TvPressable style={styles.ghostBtn} onPress={cycleLang}>
                  <Text style={styles.ghostLabel}>Idioma: {langLabel}</Text>
                </TvPressable>
              ) : null}
              <TvPressable style={styles.ghostBtn} onPress={markCurrentFailed}>
                <View style={styles.btnContent}>
                  <Ionicons name="thumbs-down" size={18} color={colors.text} />
                  <Text style={styles.ghostLabel}>No funciona</Text>
                </View>
              </TvPressable>
              <TvPressable style={styles.ghostBtn} onPress={closePlayer}>
                <View style={styles.btnContent}>
                  <Ionicons name="close" size={18} color={colors.text} />
                  <Text style={styles.ghostLabel}>Cerrar</Text>
                </View>
              </TvPressable>
            </View>
            <Text style={styles.tvServerNames}>
              Servidor 1 · MovieMaster · Servidor 2 · UnLimPlay · Servidor 3 · VidSrc
            </Text>
            <Text style={styles.help}>
              ¿El video no carga, va lento o se congela? Prueba con otro servidor: el contenido
              viene de servicios externos y a veces uno va mal y otro bien.
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.container, layout === 'full' && styles.containerFull]}>
      {/* Encabezado NATIVO, fuera del WebView: siempre visible. */}
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Pressable style={styles.closeBtn} onPress={closePlayer}>
          <View style={styles.btnContent}>
            <Ionicons name="close" size={18} color={colors.white} />
            <Text style={styles.closeLabel}>Cerrar video</Text>
          </View>
        </Pressable>
      </View>

      {resumePosition > 0 ? (
        <Text style={styles.resumeChip}>
          Continuar desde {fmtTime(resumePosition)} — el reproductor empieza desde el inicio;
          usa su barra para saltar al minuto.
        </Text>
      ) : null}

      <View style={styles.pickers}>
        <OptionRow
          label="Servidor:"
          options={SERVICES.map((s) => ({ value: s.id, label: s.shortLabel }))}
          selected={service}
          onSelect={(v) => selectServiceManual(String(v))}
        />
        <OptionRow
          label="Modo:"
          options={[
            { value: 'auto', label: 'Auto' },
            { value: 'manual', label: 'Manual' },
          ]}
          selected={autoMode ? 'auto' : 'manual'}
          onSelect={(v) => {
            if (String(v) === 'auto') {
              enableAuto();
            } else {
              setAutoMode(false);
              autoModeRef.current = false;
            }
          }}
        />
        {activeService.warning ? (
          <View style={styles.warningRow}>
            <Ionicons name="warning" size={16} color="#ffcc00" />
            <Text style={styles.warning}>{activeService.warning}</Text>
          </View>
        ) : null}
        {autoNotice ? <Text style={styles.autoNotice}>{autoNotice}</Text> : null}
        {failedNotice ? <Text style={styles.autoNotice}>{failedNotice}</Text> : null}
        {allFailed ? (
          <View style={styles.warningRow}>
            <Ionicons name="warning" size={16} color="#ffcc00" />
            <Text style={styles.warning}>
              Ningún servidor arrancó este video. Revisa tu conexión e inténtalo de nuevo.
            </Text>
          </View>
        ) : null}
        {stalled ? (
          <View style={styles.warningRow}>
            <Ionicons name="warning" size={16} color="#ffcc00" />
            <Text style={styles.warning}>
              El video no avanza: puede estar congelado (o en pausa). Si se quedó parado, cambia
              de servidor.
            </Text>
            <Pressable
              style={styles.ghostBtn}
              onPress={() => selectServiceManual(nextServiceId(service))}>
              <Text style={styles.ghostLabel}>Cambiar de servidor</Text>
            </Pressable>
          </View>
        ) : null}
        <OptionRow
          label="Idioma (MovieMaster):"
          options={[
            { value: 'LAT', label: 'Latino' },
            { value: 'ESP', label: 'Español (España)' },
            { value: 'SUB', label: 'Subtitulado' },
          ]}
          selected={lang}
          onSelect={(v) => changeLang(String(v))}
        />
      </View>

      <View style={[styles.frameWrap, layout === 'full' ? styles.frameFull : styles.frameInline]}>
        {webLoading ? (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator color={colors.text} size="large" />
            <Text style={styles.loadingText}>Cargando video…</Text>
            {webSlow ? (
              <Text style={styles.loadingText}>Tarda mucho: prueba con otro servidor.</Text>
            ) : null}
          </View>
        ) : null}
        {webError && !allFailed ? (
          <View style={styles.loadingOverlay}>
            <Text style={styles.loadingText}>
              Este servidor no cargó el video. Prueba con otro servidor.
            </Text>
          </View>
        ) : null}
        {allFailed ? (
          <View style={styles.loadingOverlay}>
            <Text style={styles.loadingText}>
              Ningún servidor arrancó este video. Revisa tu conexión e inténtalo de nuevo.
            </Text>
            <Pressable style={styles.ghostBtn} onPress={retryAll}>
              <View style={styles.btnContent}>
                <Ionicons name="refresh" size={18} color={colors.text} />
                <Text style={styles.ghostLabel}>Reintentar</Text>
              </View>
            </Pressable>
          </View>
        ) : null}
        <EmbedWebView
          source={source}
          allowedHost={allowedHost}
          onLoadStart={() => setWebLoading(true)}
          onLoadEnd={handleLoadEnd}
          onError={handleWebError}
          onMessage={onMessage}
          webRef={webRef}
        />
      </View>

      <ProgressBar position={position} duration={duration} />

      <View style={styles.controls}>
        <Pressable style={styles.ghostBtn} onPress={() => webRef.current?.reload()}>
          <View style={styles.btnContent}>
            <Ionicons name="refresh" size={18} color={colors.text} />
            <Text style={styles.ghostLabel}>Recargar</Text>
          </View>
        </Pressable>
        <Pressable
          style={styles.ghostBtn}
          onPress={() => selectServiceManual(nextServiceId(service))}>
          <Text style={styles.ghostLabel}>Cambiar de servidor</Text>
        </Pressable>
        <Pressable style={styles.ghostBtn} onPress={markCurrentFailed}>
          <View style={styles.btnContent}>
            <Ionicons name="thumbs-down" size={18} color={colors.text} />
            <Text style={styles.ghostLabel}>No funciona</Text>
          </View>
        </Pressable>
        <Pressable style={styles.ghostBtn} onPress={closePlayer}>
          <View style={styles.btnContent}>
            <Ionicons name="close" size={18} color={colors.text} />
            <Text style={styles.ghostLabel}>Cerrar</Text>
          </View>
        </Pressable>
      </View>

      <Text style={styles.help}>
        ¿El video no carga o se congela? Prueba con otro servidor. El video se ve solo dentro
        de H!Play.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.bg,
  },
  containerFull: {
    flex: 1,
    padding: spacing.md,
  },
  // Pantalla completa de TV: fondo negro, el marco es TODO el
  // contenedor (absoluteFill) y el video lo llena al 100%.
  tvFullContainer: {
    flex: 1,
    backgroundColor: colors.black,
  },
  tvFullFrame: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.black,
  },
  tvFullHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: screenPad,
    paddingTop: 20,
    paddingBottom: 12,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  tvHeaderSpacer: {
    flex: 1,
  },
  // Aviso breve del inicio (v1.3.0): solo título, servidor y
  // advertencia. Se va solo a los 5 s o al arrancar el video.
  tvIntro: {
    position: 'absolute',
    top: 76,
    left: screenPad,
    right: screenPad,
    backgroundColor: 'rgba(0,0,0,0.55)',
    padding: 12,
    borderRadius: 8,
  },
  tvIntroTitle: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 18,
  },
  tvIntroLine: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 4,
  },
  tvIntroWarning: {
    color: '#ffcc00',
    fontSize: 13,
    marginTop: 4,
    lineHeight: 18,
  },
  tvIntroResume: {
    color: colors.text,
    fontSize: 13,
    marginTop: 6,
    lineHeight: 18,
  },
  tvAutoNotice: {
    color: '#ffcc00',
    fontSize: 13,
    marginBottom: 8,
    lineHeight: 18,
  },
  tvStallRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
    flexWrap: 'wrap',
  },
  tvServerNames: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 8,
  },
  // Línea fina de progreso (v1.3.0): visible siempre abajo en TV
  // con datos reales, aunque los controles estén ocultos.
  tvThinProgress: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  tvThinFill: {
    height: '100%',
    backgroundColor: colors.red,
  },
  tvFullBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: screenPad,
    paddingTop: 12,
    paddingBottom: 20,
    backgroundColor: 'rgba(0,0,0,0.65)',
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
  btnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  closeLabel: {
    color: colors.white,
    fontWeight: '800',
  },
  pickers: {
    marginTop: 8,
  },
  warningRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 8,
  },
  warning: {
    color: '#ffcc00',
    lineHeight: 20,
    flex: 1,
  },
  autoNotice: {
    color: '#ffcc00',
    lineHeight: 20,
    marginTop: 8,
  },
  resumeChip: {
    color: colors.text,
    fontSize: 13,
    marginTop: 8,
    lineHeight: 18,
  },
  frameWrap: {
    marginTop: 12,
    backgroundColor: colors.black,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    overflow: 'hidden',
  },
  frameFull: {
    flex: 1,
  },
  frameInline: {
    aspectRatio: 16 / 9,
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
    textAlign: 'center',
    paddingHorizontal: 24,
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
  serverBtnActive: {
    borderColor: colors.red,
    backgroundColor: '#2a1215',
  },
  ghostLabel: {
    color: colors.text,
    fontWeight: '700',
  },
  serverLabelActive: {
    color: colors.white,
    fontWeight: '800',
  },
  help: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 12,
    lineHeight: 18,
  },
});
