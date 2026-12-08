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
//     local que lo incrusta (ver punto 7), a la que el iframe le
//     postea sus eventos como a su padre.
//  6. El video se ve dentro de H!Play por defecto. La excepción
//     es el botón "Abrir fuera de la app": abre el embed en el
//     navegador/reproductor externo del dispositivo, solo cuando
//     el usuario lo pide explícitamente, como salida cuando el
//     WebView se traba o va lento en TV. No es automático.
//  7. MovieMaster se niega a reproducir si su URL se carga como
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
// servicio son las salidas de emergencia, igual que en el web.
// La reproducción real en el celular/TV NO está verificada aquí.
// =====================================================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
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
}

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
const ProgressBar = React.memo(
  ({ position, duration }: { position: number; duration: number }): React.JSX.Element => {
    const percent = duration > 0 ? Math.min(100, Math.round((position / duration) * 100)) : 0;
    return (
      <View style={styles.progress}>
        <Text style={styles.progressText}>
          {duration > 0 ? fmtTime(position) + ' / ' + fmtTime(duration) : 'Reproduciendo…'}
        </Text>
        <View style={styles.progressBar}>
          <View style={[styles.progressFill, { width: pct(percent) }]} />
        </View>
      </View>
    );
  },
);

ProgressBar.displayName = 'ProgressBar';

export const PlayerView = ({
  item,
  season,
  episode,
  initialService,
  initialLang,
  layout,
  onClose,
}: PlayerViewProps): React.JSX.Element => {
  const { recordPlayback } = useApp();
  const [service, setService] = useState(initialService);
  const [lang, setLang] = useState(initialLang);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [webLoading, setWebLoading] = useState(true);
  const [webError, setWebError] = useState(false);
  const [webSlow, setWebSlow] = useState(false);
  const [externalError, setExternalError] = useState(false);
  const webRef = useRef<WebView | null>(null);
  const positionRef = useRef(0);
  const durationRef = useRef(0);
  // Solo para espaciar los guardados (cada 15 s): no es estado
  // de render, así que vive en un ref. Se reinicia cuando el
  // progreso vuelve a 0 (ver handleTime).
  const lastSavedRef = useRef(0);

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
  const nextService = serviceById(nextServiceId(service));
  const langLabel = (LANGS.find((l) => l.value === lang) || LANGS[0]).label;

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

  // Espejo del progreso para closePlayer: así closePlayer no
  // cambia cada segundo y el BackHandler no se re-suscribe.
  useEffect(() => {
    positionRef.current = position;
    durationRef.current = duration;
  }, [position, duration]);

  // Si el video tarda más de 20 s en cargar, avisar (no quedarse
  // en "Cargando video…" para siempre): en TV es la señal de
  // cambiar de servicio.
  useEffect(() => {
    if (!webLoading) {
      return undefined;
    }
    const timer = setTimeout(() => setWebSlow(true), 20000);
    return () => clearTimeout(timer);
  }, [webLoading]);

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
      setPosition((prev) => (prev === posSec ? prev : posSec));
      setDuration((prev) => (prev === durSec ? prev : durSec));
      if (pos - lastSavedRef.current >= 15) {
        lastSavedRef.current = pos;
        saveProgress(pos, dur);
      }
    },
    [saveProgress],
  );

  const closePlayer = useCallback((): void => {
    saveProgress(positionRef.current, durationRef.current);
    onClose();
  }, [saveProgress, onClose]);

  // Atrás del sistema (botón Atrás de Android / del control de TV)
  // cierra el reproductor y guarda el minuto: sin esto, en la
  // pantalla completa el único escape era el botón en pantalla.
  useEffect(() => {
    if (layout !== 'full') {
      return undefined;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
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

  const cycleLang = useCallback((): void => {
    const i = LANGS.findIndex((l) => l.value === lang);
    setLang(LANGS[(i + 1) % LANGS.length].value);
  }, [lang]);

  // Abrir fuera de la app: salida de emergencia cuando el WebView
  // se traba o va lento. Abre el embed en el navegador o
  // reproductor externo del dispositivo. Solo a petición del
  // usuario; MovieMaster puede pedir que se abra incrustado, así
  // que si falla, el mensaje lo dice y se sigue dentro de la app.
  const openExternal = useCallback(async (): Promise<void> => {
    setExternalError(false);
    try {
      const ok = await Linking.canOpenURL(embedUrl);
      if (!ok) {
        setExternalError(true);
        return;
      }
      await Linking.openURL(embedUrl);
    } catch {
      setExternalError(true);
    }
  }, [embedUrl]);

  // Pantalla completa de TV: el WebView llena la pantalla (sin
  // sidebar ni header encima: Player es pantalla del stack).
  // El encabezado y los controles son OVERLAY (absolute, encima
  // del video), no filas del layout: el video ocupa el 100%.
  const tvFull = layout === 'full' && isTV;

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
                  Tarda mucho: prueba con otro servicio (botón “Cambiar a…” abajo).
                </Text>
              ) : null}
            </View>
          ) : null}
          {webError ? (
            <View style={styles.loadingOverlay}>
              <Text style={styles.loadingText}>
                Este servicio no cargó el video. Prueba con otro servicio.
              </Text>
            </View>
          ) : null}
          <EmbedWebView
            source={source}
            allowedHost={allowedHost}
            onLoadStart={() => setWebLoading(true)}
            onLoadEnd={() => setWebLoading(false)}
            onError={() => setWebError(true)}
            onMessage={onMessage}
            webRef={webRef}
          />
        </View>

        {/* Encabezado flotante: no quita altura al video. */}
        <View style={styles.tvFullHeader} pointerEvents="box-none">
          <Text style={styles.tvFullTitle} numberOfLines={1}>
            {title}
          </Text>
          <TvPressable style={styles.closeBtn} onPress={closePlayer}>
            <View style={styles.btnContent}>
              <Ionicons name="close" size={18} color={colors.white} />
              <Text style={styles.closeLabel}>Cerrar video</Text>
            </View>
          </TvPressable>
        </View>

        {activeService.warning ? (
          <View style={styles.tvFullWarning} pointerEvents="none">
            <Ionicons name="warning" size={16} color="#ffcc00" />
            <Text style={styles.warning}>{activeService.warning}</Text>
          </View>
        ) : null}

        {/* Controles flotantes abajo: tampoco quitan altura. */}
        <View style={styles.tvFullBottom}>
          <Text style={styles.tvFullServiceLine}>
            {activeService.shortLabel} · {langLabel}
          </Text>
          <ProgressBar position={position} duration={duration} />
          <View style={styles.controls}>
            <TvPressable style={styles.ghostBtn} onPress={() => webRef.current?.reload()}>
              <View style={styles.btnContent}>
                <Ionicons name="refresh" size={18} color={colors.text} />
                <Text style={styles.ghostLabel}>Recargar</Text>
              </View>
            </TvPressable>
            <TvPressable style={styles.ghostBtn} onPress={() => setService(nextService.id)}>
              <Text style={styles.ghostLabel}>Cambiar a {nextService.shortLabel}</Text>
            </TvPressable>
            {service === MOVIEMASTER ? (
              <TvPressable style={styles.ghostBtn} onPress={cycleLang}>
                <Text style={styles.ghostLabel}>Idioma: {langLabel}</Text>
              </TvPressable>
            ) : null}
            <TvPressable style={styles.ghostBtn} onPress={openExternal}>
              <View style={styles.btnContent}>
                <Ionicons name="open-outline" size={18} color={colors.text} />
                <Text style={styles.ghostLabel}>Abrir fuera de la app</Text>
              </View>
            </TvPressable>
            <TvPressable style={styles.ghostBtn} onPress={closePlayer}>
              <View style={styles.btnContent}>
                <Ionicons name="close" size={18} color={colors.text} />
                <Text style={styles.ghostLabel}>Cerrar</Text>
              </View>
            </TvPressable>
          </View>
          {externalError ? (
            <Text style={styles.warning}>
              No se pudo abrir fuera de la app en este dispositivo. Sigue dentro de H!Play o
              cambia de servicio.
            </Text>
          ) : null}
          <Text style={styles.help}>
            ¿El video no carga, va lento o se congela? Prueba con otro servicio: el contenido
            viene de servicios externos y a veces uno va mal y otro bien.
          </Text>
        </View>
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

      <View style={styles.pickers}>
        <OptionRow
          label="Servicio:"
          options={SERVICES.map((s) => ({ value: s.id, label: s.shortLabel }))}
          selected={service}
          onSelect={(v) => setService(String(v))}
        />
        {activeService.warning ? (
          <View style={styles.warningRow}>
            <Ionicons name="warning" size={16} color="#ffcc00" />
            <Text style={styles.warning}>{activeService.warning}</Text>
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
          onSelect={(v) => setLang(String(v))}
        />
      </View>

      <View style={[styles.frameWrap, layout === 'full' ? styles.frameFull : styles.frameInline]}>
        {webLoading ? (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator color={colors.text} size="large" />
            <Text style={styles.loadingText}>Cargando video…</Text>
            {webSlow ? (
              <Text style={styles.loadingText}>
                Tarda mucho: prueba con otro servicio.
              </Text>
            ) : null}
          </View>
        ) : null}
        {webError ? (
          <View style={styles.loadingOverlay}>
            <Text style={styles.loadingText}>
              Este servicio no cargó el video. Prueba con otro servicio.
            </Text>
          </View>
        ) : null}
        <EmbedWebView
          source={source}
          allowedHost={allowedHost}
          onLoadStart={() => setWebLoading(true)}
          onLoadEnd={() => setWebLoading(false)}
          onError={() => setWebError(true)}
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
        <Pressable style={styles.ghostBtn} onPress={() => setService(nextService.id)}>
          <Text style={styles.ghostLabel}>Cambiar a {nextService.shortLabel}</Text>
        </Pressable>
        <Pressable style={styles.ghostBtn} onPress={openExternal}>
          <View style={styles.btnContent}>
            <Ionicons name="open-outline" size={18} color={colors.text} />
            <Text style={styles.ghostLabel}>Abrir fuera de la app</Text>
          </View>
        </Pressable>
        <Pressable style={styles.ghostBtn} onPress={closePlayer}>
          <View style={styles.btnContent}>
            <Ionicons name="close" size={18} color={colors.text} />
            <Text style={styles.ghostLabel}>Cerrar</Text>
          </View>
        </Pressable>
      </View>
      {externalError ? (
        <Text style={styles.warning}>
          No se pudo abrir fuera de la app en este dispositivo.
        </Text>
      ) : null}

      <Text style={styles.help}>
        ¿El video no carga o se congela? Prueba con el otro servicio. El video se ve solo
        dentro de H!Play, salvo que lo abras fuera con el botón de arriba.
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
  tvFullTitle: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 18,
    flex: 1,
  },
  tvFullWarning: {
    position: 'absolute',
    top: 76,
    left: screenPad,
    right: screenPad,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.55)',
    padding: 8,
    borderRadius: 8,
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
  tvFullServiceLine: {
    color: colors.muted,
    fontSize: 13,
    marginBottom: 4,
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
