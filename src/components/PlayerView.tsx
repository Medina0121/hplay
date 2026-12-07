// Reproductor de video reutilizable: WebView con el embed.
// Se usa de dos formas:
//  - inline (layout="inline") dentro de la ficha de Detalle, debajo
//    de la sinopsis, como en el web (v4): 16:9, sin pantalla aparte.
//  - full (layout="full") en la pantalla Player, a la que se llega
//    desde Inicio (Seguir viendo) e Historial.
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
//     host del embed en uso (api.moviemaster.lat o unlimplay.com).
//     Cualquier otro destino (ventana, redirección, anuncio) se
//     rechaza con false. `about:blank` se permite (carga inicial).
//     Si un servicio deja de cargar su video por este filtro, pon
//     STRICT_NAVIGATION en false (abajo) y avisa: es el interruptor
//     de emergencia, no un ajuste normal.
//  4. mediaPlaybackRequiresUserAction={false}: el autoplay=1 de
//     MovieMaster funciona con el toque que abrió el reproductor.
//  5. injectedJavaScript reenvía los eventos mm:time de MovieMaster
//     al puente (window.ReactNativeWebView.postMessage) para pintar
//     la barra de progreso y guardar el minuto. Solo reenvía
//     eventos con type 'mm:time'; no toca nada más de la página.
//     Corre en el documento principal del WebView: con UnLimPlay es
//     el propio embed; con MovieMaster es la página local que lo
//     incrusta (ver punto 7), a la que el iframe le postea sus
//     eventos como a su padre.
//  6. Sin enlaces externos de ningún tipo: el video se ve SOLO
//     dentro de la app y la fuente queda oculta. Si un servicio
//     rechaza la reproducción, la única salida es cambiar al otro
//     servicio con el botón de cambio.
//  7. MovieMaster se niega a reproducir si su URL se carga como
//     documento principal ("Este reproductor solo funciona
//     incrustado", visto en el celular 6 dic 2026): en un WebView
//     el embed ES el documento principal, así que para MovieMaster
//     se carga una página local (buildFramedEmbedHtml) que lo
//     incrusta en un <iframe> con el mismo sandbox del web app
//     (allow-scripts allow-same-origin allow-forms
//     allow-presentation, allow="encrypted-media; fullscreen" +
//     allowfullscreen para que funcione su botón de pantalla
//     completa, sin popunders). UnLimPlay carga directo: ahí sí funciona
//     (verificado en el celular 6 dic 2026).
//
// QUÉ NO CUBRE (honesto): el WebView no tiene sandbox, así que un
// script del embed dentro de su propio host no se puede distinguir
// de la navegación legítima del reproductor; el filtro es por host,
// no por ruta. El botón nativo "Cerrar video" y el cambio de
// servicio son las salidas de emergencia, igual que en el web.
// La reproducción real en el celular/TV NO está verificada aquí.
// =====================================================================

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import type { WebViewProps } from 'react-native-webview';
import type { TitleItem } from '../types';
import { colors, isTV, pct, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { OptionRow } from './WatchControls';
import {
  buildEmbedUrl,
  buildFramedEmbedHtml,
  embedHost,
  LANGS,
  MOVIEMASTER,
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
  const webRef = useRef<WebView | null>(null);
  const lastPositionRef = useRef(0);
  const lastDurationRef = useRef(0);
  const lastSavedRef = useRef(0);

  // Llegar aquí implica que el usuario ya tocó "Reproducir": el
  // embed se construye con autoplay=1 (MovieMaster lo documenta).
  const embedUrl = buildEmbedUrl(service, item, lang, season, episode, true);
  // Solo MovieMaster necesita ir incrustado en un iframe (ver punto 7
  // arriba); UnLimPlay carga directo porque ahí sí funciona.
  const framed = service === MOVIEMASTER;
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

  // Pantalla completa de TV: el WebView llena la pantalla (sin
  // sidebar ni header encima: Player es pantalla del stack). Sin
  // selectores: el servicio y el idioma ya se eligieron en la
  // ficha; aquí solo queda cambiar de servicio si el video no
  // carga. El botón Cerrar y Atrás siempre están disponibles.
  const tvFull = layout === 'full' && isTV;
  const langLabel = (LANGS.find((l) => l.value === lang) || LANGS[0]).label;

  return (
    <View
      style={[
        styles.container,
        layout === 'full' && styles.containerFull,
        tvFull && styles.tvFullContainer,
      ]}>
      {/* Encabezado NATIVO, fuera del WebView: siempre visible. */}
      <View style={[styles.header, tvFull && styles.tvFullHeader]}>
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

      {tvFull ? null : (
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
      )}
      {tvFull && activeService.warning ? (
        <View style={[styles.warningRow, styles.tvFullWarning]}>
          <Ionicons name="warning" size={16} color="#ffcc00" />
          <Text style={styles.warning}>{activeService.warning}</Text>
        </View>
      ) : null}

      <View
        style={[
          styles.frameWrap,
          layout === 'full' ? styles.frameFull : styles.frameInline,
          tvFull && styles.tvFullFrame,
        ]}>
        {webLoading ? (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator color={colors.text} size="large" />
            <Text style={styles.loadingText}>Cargando video…</Text>
          </View>
        ) : null}
        <TypedWebView
          ref={webRef}
          source={framed ? { html: buildFramedEmbedHtml(embedUrl) } : { uri: embedUrl }}
          style={styles.webview}
          javaScriptEnabled
          domStorageEnabled
          allowsFullscreenVideo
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

      <View style={tvFull ? styles.tvFullBottom : undefined}>
        {tvFull ? (
          <Text style={styles.tvFullServiceLine}>
            {activeService.shortLabel} · {langLabel}
          </Text>
        ) : null}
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
            <View style={styles.btnContent}>
              <Ionicons name="refresh" size={18} color={colors.text} />
              <Text style={styles.ghostLabel}>Recargar</Text>
            </View>
          </Pressable>
          <Pressable style={styles.ghostBtn} onPress={() => setService(otherService.id)}>
            <Text style={styles.ghostLabel}>Cambiar a {otherService.shortLabel}</Text>
          </Pressable>
          <Pressable style={styles.ghostBtn} onPress={closePlayer}>
            <View style={styles.btnContent}>
              <Ionicons name="close" size={18} color={colors.text} />
              <Text style={styles.ghostLabel}>Cerrar</Text>
            </View>
          </Pressable>
        </View>

        {tvFull ? null : (
          <Text style={styles.help}>
            ¿El video no carga o se congela? Prueba con el otro servicio. El video se ve solo
            dentro de H!Play.
          </Text>
        )}
      </View>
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
  // Pantalla completa de TV: fondo negro, sin padding (el video
  // llega hasta los bordes) y el marco sin borde ni radio.
  tvFullContainer: {
    flex: 1,
    backgroundColor: colors.black,
    padding: 0,
  },
  tvFullHeader: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  tvFullWarning: {
    paddingHorizontal: 16,
  },
  tvFullFrame: {
    marginTop: 8,
    borderWidth: 0,
    borderRadius: 0,
  },
  tvFullBottom: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  tvFullServiceLine: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 8,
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
