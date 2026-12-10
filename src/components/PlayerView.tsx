// Reproductor de video reutilizable: WebView con el embed.
// Se usa de dos formas:
//  - inline (layout="inline") dentro de la ficha de Detalle, debajo
//    de la sinopsis, como en el web (v4): 16:9, sin pantalla aparte.
//  - full (layout="full") en la pantalla Player, a la que se llega
//    desde Inicio (Seguir viendo), Historial y la ficha de TV.
//
// v1.6.0 — CINCO SERVIDORES, PREFERENCIAS Y BARRA DE TV:
//  - Se quitaron VidSrc y XXIKU (Toon, 8 dic 2026): quedan
//    MovieMaster, UnLimPlay, VideoAPI, VideoApp y VidRift. El
//    modo Auto y las listas ciclan solo entre los 5.
//  - Preferencias del perfil: audio preferido (LAT/ESP/SUB) y
//    calidad preferida (720p/Auto). MovieMaster usa el audio en
//    su parámetro lang; VidRift lo aplica por postMessage
//    (vidrift:get-state + vidrift:set, ver abajo); VideoAPI,
//    VideoApp y UnLimPlay no tienen parámetro documentado para
//    esto y usan su menú interno.
//  - Atrás en TV full CIERRA el reproductor (v1.5.0 lo cambió a
//    alternar la barra y Toon no podía salir: 8 dic 2026). La
//    tecla Menú muestra/oculta la barra. En celular Atrás ya
//    cerraba y no se toca.
//  - La barra ya NO se auto-oculta mientras se elige: el
//    temporizador de 5 s se reinicia con cada tecla y se PAUSA
//    mientras el foco esté en un botón de la barra. Menú la
//    oculta cuando se quiere.
//  - Idioma y Calidad en la barra de TV (fuera del video): el
//    control no entra a los menús internos del embed, así que
//    Idioma cicla LAT/ESP/SUB (MovieMaster recarga con el nuevo
//    lang; VidRift manda vidrift:set con la pista en español;
//    en los demás solo avisa que se elige dentro de su
//    reproductor) y Calidad cicla 720p/Auto solo en VidRift.
//  - Autoplay en TV (ver players.ts por servidor): MovieMaster
//    y VideoAPI ya llevaban autoplay=1; VideoApp lo lleva desde
//    v1.6.0 como experimento (misma empresa que VideoAPI; si su
//    reproductor lo ignora, no rompe nada). VidRift hace
//    autoplay silenciado por defecto y el sonido entra con la
//    primera interacción; UnLimPlay no documenta autoplay.
//
// v1.6.0 — VIDRIFT: AUDIO Y CALIDAD AUTOMÁTICOS:
// La doc oficial (vidrift.net, leída 9 dic 2026) confirma:
//  - vidrift:get-state → vidrift:state con servers[],
//    sources[] (la etiqueta lleva "Servidor · Idioma"),
//    qualities[] (valores opacos + {value:'auto',label:'Auto'}),
//    audios[] (vacío si hay una sola pista), subtitles[],
//    quality/audio/server/source actuales. El estado se reenvía
//    solo cuando algo cambia.
//  - vidrift:set acepta quality por ETIQUETA ('720p') sin leer
//    la lista, y audio/server/source/subtitle por el `value` de
//    la lista. También existe vidrift:quality-preference con
//    label '720p'/'Auto'. Los fallos llegan como
//    vidrift:command-error con reason ('invalid',
//    'click-required', 'not-ready', 'unavailable').
//  - ANTES del primer clic dentro del reproductor solo se
//    aceptan `pause` y `get-state`: un `set` puede ser
//    rechazado con click-required en TV. H!Play lo reintenta en
//    el siguiente vidrift:progress (para entonces el usuario ya
//    habrá pulsado OK dentro del video). Si el título no trae
//    pista en español o no trae 720p, se deja lo que trae el
//    reproductor, sin romper nada.
//  - El idioma del audio solo está en la ETIQUETA de la lista
//    ("Vela · English"): se busca /español|spanish|latino/i.
//    No hay parámetro de audio ni de calidad por URL (la tabla
//    de parámetros no los tiene; solo sub=es y dub=1 para
//    anime). Por eso todo esto va por postMessage, no por URL.
//
// v1.5.0 — BARRA DE CONTROLES FUERA DEL VIDEO EN TV:
// La foto de Toon (8 dic 2026, v1.4.0) mostró el problema que
// quedaba: nuestros controles de TV, aunque se auto-ocultaban,
// seguían siendo un OVERLAY sobre el video y tapaban los
// controles del propio embed: solo se podía dar play, no se
// podía adelantar ni saltar anuncios, y el foco se perdía. El
// layout 'full' en TV ya no es un WebView a pantalla completa
// con overlays: es una COLUMNA — área de video (flex:1, solo
// el WebView) y, DEBAJO, una barra de controles como fila
// normal del layout, nunca absoluta sobre el video. El
// encabezado flotante con Cerrar desaparece (Cerrar vive en la
// barra). El aviso breve del inicio (título + servidor +
// advertencia + chip "Continuar desde") vive en la barra, como
// texto, no como overlay. La línea fina de progreso es una
// franja de 4 px directamente debajo del video (fila del
// layout, no absoluta), visible solo con datos reales. Los
// overlays de "Cargando video…", error y "ningún servidor
// arrancó" se quedan como estaban: cubren solo el área de
// video mientras no hay video que ver, con sus botones
// enfocables.
//
// v1.5.0 — FOCO AL WEBVIEW:
// Cuando la barra está oculta, NINGÚN elemento de H!Play
// enfocable está en pantalla y el WebView lleva
// hasTVPreferredFocus, para que flechas/OK/pausa vayan a los
// controles del propio embed (adelantar, pausar, saltar
// anuncios). Cuando la barra está visible, su primer botón
// (Recargar) lleva hasTVPreferredFocus. useTVEventHandler ya
// NO muestra los controles con cualquier tecla: solo la tecla
// de menú ('menu') los muestra u oculta; las demás teclas se
// dejan pasar al WebView. Atrás CIERRA el reproductor (v1.6.0:
// en v1.5.0 solo alternaba la barra y no se podía salir); para
// cerrar también está el botón Cerrar de la barra.
//  LÍMITE HONESTO: que las teclas lleguen de verdad al embed
//  depende de cada TV box y del WebView, y NO está verificado
//  en TV real: Toon tiene que probarlo en su TV (flechas y OK
//  dentro del video con la barra oculta, y la tecla de menú
//  para recuperar la barra). Si un box se tragara las teclas,
//  el respaldo sigue siendo Menú (muestra la barra).
//
// v1.5.0 — PODA DE CONTROLES Y SERVIDORES POR PERFIL:
// En TV se QUITÓ el botón de Idioma del reproductor y en el
// layout inline se quitó el OptionRow "Idioma (MovieMaster)":
// el idioma por título se ajusta en la ficha de Detalle y en
// Ajustes, donde ya está. El estado `lang` se mantiene (viene
// de initialLang y de la preferencia guardada del título) solo
// para construir la URL de MovieMaster. Los servidores
// visibles dependen del perfil activo: adultos ven los 5
// (MovieMaster, UnLimPlay, VideoAPI, VideoApp y VidRift), los
// niños solo los kidSafe (MovieMaster, UnLimPlay y VidRift;
// VideoAPI y VideoApp quedan fuera por sus anuncios
// emergentes). Esa lista visible se usa en TODOS lados:
// botones Servidor en TV, OptionRow de Servidor en inline,
// orden del modo Auto, primer servidor de reintento y
// `nextServiceId`. Si el servicio inicial o el último bueno
// guardado no está en la lista visible, se cae al primer
// servidor visible (MovieMaster).
// (v1.6.0: el botón Idioma VOLVIÓ a la barra de TV, porque en
// TV el control no entra a los menús internos del embed: ver
// el apartado v1.6.0 arriba.)
//
// v1.5.0 — VIDRIFT (Servidor 5) Y SU PROTOCOLO postMessage:
// VidRift (embed.vidrift.net) es el único embed con protocolo
// rico, verificado en vivo con The Matrix (TMDB 603) el 8 dic
// 2026: reproduce de verdad, subtítulos en español, audio en
// latino no garantizado (ver spike-sololatino-cuevana.md §8.4
// y §9). Sus eventos llegan al puente como JSON con type
// 'vidrift:*' y se escuchan
// SOLO cuando el servicio activo es VidRift:
//  - vidrift:progress (cada 5 s, currentTime+duration) →
//    alimenta handleTime como mm:time: progreso real, evidencia
//    de arranque REAL (no "cargó la página") y guardado de minuto
//    cada 15 s. El detector de paro (10 s sin progress) también
//    aplica a VidRift; vidrift:paused lo frena para no avisar de
//    un paro cuando el usuario pausó a propósito.
//  - vidrift:resume (seek real): al cargar el embed, si hay
//    posición guardada (resumePosition > 0), se envía el comando
//    de resume con ese segundo por injectJavaScript, y se reintenta
//    una vez si el primer progress sigue lejos del minuto. El
//    chip "Continuar desde" dice en VidRift "saltando a ese
//    minuto"; en los demás servidores queda el texto honesto de
//    que empieza desde el inicio.
//  - vidrift:ui-visible / ui-hidden: cuando el embed muestra sus
//    controles, la barra de H!Play se oculta (TV full) para no
//    duplicar; ui-hidden NO la reabre (la muestra Menú), para
//    no pelearse con el auto-ocultado de 5 s.
//  - vidrift:wont-play (con reason) → servidor fallido: en modo
//    Auto cambia solo al siguiente no probado; en manual muestra
//    el error con el reason. NO se marca en el mapa de fallos de
//    7 días (eso es solo para el botón "No funciona" explícito).
//  - vidrift:ended → guarda el progreso final y muestra la barra;
//    vidrift:exit → muestra la barra (no cierra solo).
//  - vidrift:fullscreen (fs=parent) → se ignora: el fullscreen lo
//    maneja el layout de H!Play.
//  - vidrift:state (respuesta a get-state, v1.6.0) → se guarda y
//    se usa para aplicar audio en español y calidad 720p con
//    vidrift:set (ver el apartado v1.6.0 arriba).
//  - vidrift:command-error (v1.6.0) → si el reason es
//    click-required, el `set` se reintenta en el siguiente
//    progress (el usuario ya habrá pulsado dentro del video).
//  - handleLoadEnd NO marca evidencia para VidRift: la evidencia
//    real llega con el primer vidrift:progress, así el modo Auto
//    de 15 s funciona con señal real. Para los demás queda el
//    comportamiento actual ("cargó la página").
//  DUDA DE FORMATO (resume): la doc del spike (§8.4) nombra el
//  comando 'vidrift:resume' pero no detalla el campo del segundo
//  ni si se manda como objeto o como string JSON. Se manda como
//  objeto { type: 'vidrift:resume', time: <seg>, currentTime:
//  <seg> } con window.postMessage desde el propio documento del
//  embed (VidRift carga directo, sin marco: el injectedJavaScript
//  corre en su página y postear a window dispara su propio
//  listener). Si en TV real el resume no salta, probar la forma
//  string JSON o el campo exacto de su doc; mientras tanto el
//  chip de VidRift promete el salto.
//  PENDIENTE DE VERIFICAR EN TV REAL: que el resume salte de
//  verdad al minuto guardado; que ui-visible no pelee con el
//  auto-ocultado de 5 s; que el progress llegue cada 5 s y el
//  detector de paro no dé falsos positivos en pausa; que el
//  reason de wont-play llegue legible. El puente entrega
//  event.nativeEvent.data como string, pero los eventos de
//  VidRift pueden llegar como objeto ya parseado o como string
//  JSON: onMessage maneja ambos con parseo defensivo.
//
// v1.2.0 — PANTALLA COMPLETA REAL EN TV:
// Antes el modo TV "a pantalla completa" seguía siendo un layout
// en columna: encabezado + marco + barra de progreso + botones
// ocupaban altura, así que el video quedaba en ~60% de la
// pantalla. Ahora el WebView es absoluteFill (100% ancho y alto)
// y el encabezado y los controles son un OVERLAY encima del
// video, no parte del layout: el video ocupa el 100% y los
// controles flotan sobre él con fondo semitransparente.
// (v1.5.0: el overlay se quitó; el video ya no ocupa el 100%
// sino flex:1 con la barra de controles debajo, ver arriba.)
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
//     (v1.5.0: solo la tecla de menú muestra la barra; las demás
//     van al WebView. v1.6.0: Atrás cierra el reproductor y Menú
//     muestra/oculta la barra; el auto-ocultado se pausa
//     mientras el foco está en la barra.)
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
//     (v1.5.0: la línea fina es una fila del layout directamente
//     debajo del video, no un overlay absoluto.)
//  LÍMITE HONESTO: useTVEventHandler escucha las teclas a nivel
//  de la actividad; si el WebView se tragara una tecla en algún
//  TV box, el respaldo es Menú (muestra los controles). La
//  reproducción real en el celular/TV NO está verificada aquí.
//
// v1.3.0 — MODO AUTO DE SERVIDORES:
// Los servicios se llaman ahora "Servidor 1/2/3/…" (son lo
// mismo de antes: MovieMaster, UnLimPlay, VideoAPI, VideoApp y
// VidRift; VidSrc y XXIKU se quitaron en v1.6.0). En modo Auto
// (por defecto) la app empieza por el último servidor que
// funcionó para ese título (memoria en AsyncStorage, ver
// services/servers.ts) y, si un servidor no arranca en 15 s, cambia
// SOLA al siguiente no probado y avisa. Si se acaban los visibles,
// muestra el error con botón Recargar. Elegir un servidor a mano
// pasa a modo manual y detiene el auto-cambio; el botón Auto lo
// vuelve a activar.
//  Evidencia de "arrancó": en MovieMaster, el primer mm:time con
//  currentTime > 0 o duration > 0; en VidRift, el primer
//  vidrift:progress. En UnLimPlay, VideoAPI y VideoApp NO hay
//  eventos de progreso: que su página cargue sin error se toma
//  como arranque (señal débil, documentada como tal).
//  Paro a mitad (MovieMaster y VidRift): si ya reproducía y pasan
//  10 s sin mm:time / vidrift:progress, se avisa con botón
//  "Cambiar de servidor". NO se cambia solo a mitad: un video en
//  pausa tampoco manda mm:time, así que no se puede distinguir
//  pausa de congelamiento desde fuera del embed. (En VidRift la
//  pausa SÍ se distingue: vidrift:paused frena el aviso.)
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
// verificado 8 dic 2026), y UnLimPlay tampoco. Así que el
// reproductor empieza desde el inicio y el chip lo dice claro:
// "el reproductor empieza desde el inicio; usa su barra para
// saltar al minuto". No se inventa ningún parámetro de URL ni se
// finge que reanuda.
// (v1.5.0: VidRift es la excepción: vidrift:resume hace seek real
// al minuto guardado, ver el apartado v1.5.0-VidRift arriba.)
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
//     host del embed en uso (api.moviemaster.lat, unlimplay.com,
//     videoapi.la, videoapp.zip o embed.vidrift.net). Cualquier
//     otro destino (ventana, redirección, anuncio) se rechaza
//     con false. `about:blank` se permite (carga inicial). Si un
//     servicio deja de cargar su video por este filtro, pon
//     STRICT_NAVIGATION en false (abajo) y avisa: es el
//     interruptor de emergencia, no un ajuste normal.
//  4. mediaPlaybackRequiresUserAction={false}: el autoplay=1 de
//     MovieMaster funciona con el toque que abrió el reproductor.
//  5. injectedJavaScript reenvía los eventos del embed al puente
//     (window.ReactNativeWebView.postMessage) para pintar la barra
//     de progreso y guardar el minuto: 'mm:time' de MovieMaster y
//     'vidrift:*' de VidRift (progress, paused, ui-visible,
//     wont-play, ended...). Solo reenvía esos tipos; no toca nada
//     más de la página.
//     Corre en el documento principal del WebView: con UnLimPlay
//     y VidRift es el propio embed; con MovieMaster es la página
//     local que lo incrusta (ver punto 6), a la que el iframe le
//     postea sus eventos como a su padre.
//  6. MovieMaster se niega a reproducir si su URL se carga como
//     documento principal ("Este reproductor solo funciona
//     incrustado", visto en el celular 6 dic 2026): en un WebView
//     el embed ES el documento principal, así que para MovieMaster
//     se carga una página local (buildFramedEmbedHtml) que lo
//     incrusta en un <iframe> con el mismo sandbox del web app.
//     UnLimPlay, VidRift, VideoAPI y VideoApp cargan directo o
//     enmarcados según needsFramedEmbed (VideoAPI y VideoApp van
//     enmarcados por su sesión con Referer): ahí sí funciona.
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
import { LinearGradient } from 'expo-linear-gradient';
import { WebView } from 'react-native-webview';
import type { WebViewProps } from 'react-native-webview';
import type { TitleItem } from '../types';
import { colors, isTV, pct, screenPad, sizes, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { OptionRow } from './WatchControls';
import { TvPressable } from './TvFocus';
import {
  buildEmbedUrl,
  buildFramedEmbedHtml,
  embedHost,
  MOVIEMASTER,
  VIDRIFT,
  needsFramedEmbed,
  nextServiceId,
  serviceById,
  servicesForProfile,
  sortServicesLatinoFirst,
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
// Enviar a TV (v1.7.0, Ola 2A): el reproductor reporta el
// minuto real al receptor para que GET /status lo devuelva al
// celular. Solo escribe en el estado del módulo del receptor:
// en el celular no se lee nunca y no cuesta re-render.
import { reportTvPlaybackStopped, updateTvPlaybackStatus } from '../services/tvReceiver';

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

// Reenvía los eventos del embed al puente nativo.
//  - MovieMaster: 'mm:time' (tiempo y duración).
//  - VidRift: cualquier evento 'vidrift:*' (progress, paused,
//    ui-visible, wont-play, ended...). VidRift carga directo,
//    sin marco: su página postea a window.parent, que es ella
//    misma, así que el listener de esta misma ventana lo caza.
// Los datos pueden venir como objeto o como string JSON: se
// normalizan a objeto y se reenvían como string JSON al puente.
// Solo reenvía estos tipos; no toca nada más de la página.
// Corre en el documento principal del WebView: con UnLimPlay
// y VidRift es el propio embed; con MovieMaster es la página
// local que lo incrusta (ver punto 6), a la que el iframe le
// postea sus eventos como a su padre.
const EMBED_EVENT_FORWARDER = `
(() => {
  try {
    window.addEventListener('message', (e) => {
      try {
        var d = e && e.data;
        if (typeof d === 'string') {
          try { d = JSON.parse(d); } catch (err) { return; }
        }
        if (!d || typeof d !== 'object') { return; }
        if (d.type === 'mm:time') {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'mm:time',
            currentTime: d.currentTime || 0,
            duration: d.duration || 0
          }));
        } else if (typeof d.type === 'string' && d.type.indexOf('vidrift:') === 0) {
          window.ReactNativeWebView.postMessage(JSON.stringify(d));
        }
      } catch (err) {}
    });
  } catch (err) {}
  return true;
})();
`;

// Mensaje de VidRift ya parseado (objeto o string JSON, ver
// onMessage). Solo se leen los campos que usa H!Play.
interface VidriftMessage {
  type?: unknown;
  currentTime?: unknown;
  duration?: unknown;
  reason?: unknown;
  command?: unknown;
  field?: unknown;
  // Campos de vidrift:state (respuesta a get-state, v1.6.0):
  // listas con { value, label } y valores actuales.
  servers?: unknown;
  sources?: unknown;
  qualities?: unknown;
  audios?: unknown;
  subtitles?: unknown;
  subtitle?: unknown;
  quality?: unknown;
  audio?: unknown;
  server?: unknown;
  source?: unknown;
  paused?: unknown;
}

// Una lista de vidrift:state (servers, sources, qualities,
// audios, subtitles): entradas { value, label }. Los valores son
// opacos (p. ej. quality "2", audio "0"): solo la etiqueta es
// legible, y el idioma del audio solo vive en la etiqueta
// ("Vela · English"). Lo que no venga como string se ignora.
const toVidriftList = (raw: unknown): { value: string; label: string }[] => {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: { value: string; label: string }[] = [];
  for (const entry of raw) {
    if (entry && typeof entry === 'object') {
      const e = entry as { value?: unknown; label?: unknown };
      if (typeof e.value === 'string' && typeof e.label === 'string') {
        out.push({ value: e.value, label: e.label });
      }
    }
  }
  return out;
};

// ¿Esta etiqueta de pista de audio es español/latino? VidRift no
// da el idioma como campo: solo como texto en la etiqueta.
const isSpanishAudioLabel = (label: string): boolean =>
  /español|spanish|latino|castellano/i.test(label);

interface EmbedWebViewProps {
  source: { html: string } | { uri: string };
  allowedHost: string;
  onLoadStart: () => void;
  onLoadEnd: () => void;
  onError: () => void;
  onMessage: (event: { nativeEvent: { data: string } }) => void;
  webRef: React.RefObject<WebView | null>;
  // v1.5.0: en TV full, true cuando la barra está oculta para que
  // las teclas vayan a los controles del propio embed.
  hasTVPreferredFocus?: boolean;
}

// El WebView, memoizado: solo se re-renderiza si cambia su source
// o el host permitido. El progreso del video (que cambia cada
// segundo) ya NO lo re-renderiza: ese era el lag al reproducir.
const EmbedWebView = React.memo(
  ({ source, allowedHost, onLoadStart, onLoadEnd, onError, onMessage, webRef, hasTVPreferredFocus }: EmbedWebViewProps): React.JSX.Element => {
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
        hasTVPreferredFocus={hasTVPreferredFocus}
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
        injectedJavaScript={EMBED_EVENT_FORWARDER}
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
// no había arrancado (v1.3.0). En celular el relleno lleva el
// degradado rojo → naranja (Neón cine); en TV sigue rojo plano.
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
          {isTV ? (
            <View style={[styles.progressFill, { width: pct(percent) }]} />
          ) : (
            <LinearGradient
              colors={[colors.red, colors.orange]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[styles.progressFill, { width: pct(percent) }]}
            />
          )}
        </View>
      </View>
    );
  },
);

ProgressBar.displayName = 'ProgressBar';

// Línea fina de progreso (v1.5.0): franja de 4 px directamente
// debajo del video, como fila del layout (no absoluta). Solo con
// datos reales (duration > 0).
const ThinProgress = React.memo(
  ({ position, duration }: { position: number; duration: number }): React.JSX.Element | null => {
    if (duration <= 0) {
      return null;
    }
    const percent = Math.min(100, Math.round((position / duration) * 100));
    return (
      <View style={styles.tvThinStrip} pointerEvents="none">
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
  const { recordPlayback, activeProfile, settings, updateSettings } = useApp();
  const [service, setService] = useState(initialService);
  const [lang, setLang] = useState(initialLang);
  // Calidad preferida del perfil (v1.6.0): '720p' | 'auto'. Solo
  // VidRift la acepta por postMessage; es el estado local del
  // botón Calidad de la barra de TV.
  const [qualityPref, setQualityPref] = useState(settings.qualityPref || '720p');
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
  // Detalle del error de carga (v1.5.0, VidRift): el reason de
  // vidrift:wont-play, si viene. Se muestra bajo el mensaje
  // genérico de error; se limpia al cambiar de servidor o al
  // haber evidencia de reproducción.
  const [loadErrorDetail, setLoadErrorDetail] = useState<string | null>(null);
  // Interfaz de TV (v1.3.0): visible al inicio, se oculta sola.
  const [controlsVisible, setControlsVisible] = useState(true);
  const [showIntro, setShowIntro] = useState(true);
  // Servidores marcados "No funciona" para este título (v1.6.0):
  // estado para pintar los puntitos de salud en las listas.
  const [failedIds, setFailedIds] = useState<Set<string>>(new Set());
  // Auto-ocultado de la barra (v1.6.0): se pausa mientras el foco
  // esté en un botón de la barra (barFocused) y se reinicia con
  // cada interacción (hideGen).
  const [barFocused, setBarFocused] = useState(false);
  const [hideGen, setHideGen] = useState(0);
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
  // VidRift en pausa (vidrift:paused): el detector de paro no
  // avisa mientras el video está en pausa a propósito.
  const vidriftPausedRef = useRef(false);
  // Veces que se envió el resume a VidRift en este título
  // (máximo 2: al cargar + un reintento si el primer progress
  // sigue lejos del minuto guardado).
  const vidriftResumeSentRef = useRef(0);
  // VidRift: último estado recibido (vidrift:state) y si ya se
  // aplicaron las preferencias de audio/calidad en este embed
  // (v1.6.0). Se reinician al cambiar de servidor o recargar.
  const vidriftStateRef = useRef<VidriftMessage | null>(null);
  const vidriftPrefsTriedRef = useRef(false);
  // VidRift con audio en español aplicado (v1.6.0): para guardar
  // el servidor como "latino" en la memoria del modo Auto.
  const vidriftSpanishAudioRef = useRef(false);
  // Espejos de las preferencias de audio/calidad para usarlas en
  // temporizadores y manejadores sin re-suscribir efectos.
  const langRef = useRef(lang);
  const audioPrefRef = useRef(settings.audioPref || 'LAT');
  const qualityPrefRef = useRef(qualityPref);
  // Botones de la barra con el foco (v1.6.0): contador, porque
  // el foco pasa de un botón a otro sin salir de la barra.
  const barFocusCountRef = useRef(0);
  // Servidores ya probados en esta sesión para este título.
  const triedRef = useRef<Set<string>>(new Set([initialService]));
  const lastGoodMapRef = useRef<LastGoodMap>({});
  // Servidores marcados como fallidos para este título (Fase 3):
  // el modo Auto los salta y nunca se guardan como último bueno.
  const failedMapRef = useRef<FailedServerMap>({});
  const failedRef = useRef<Set<string>>(new Set());
  const initialServiceRef = useRef(initialService);

  // Pantalla completa de TV (v1.5.0): COLUMNA — área de video
  // (flex:1, solo el WebView) y, debajo, la barra de controles
  // como fila normal del layout, NUNCA un overlay absoluto sobre
  // el video. Player es pantalla del stack, sin sidebar ni header
  // encima.
  const tvFull = layout === 'full' && isTV;

  // Servidores visibles según el perfil activo (v1.5.0): adultos
  // ven los 5, los niños solo los kidSafe (MovieMaster, UnLimPlay
  // y VidRift). Esta lista se usa en TODOS lados (botones
  // Servidor en TV, OptionRow de Servidor en inline, orden del
  // modo Auto, primer servidor de reintento y `nextServiceId`)
  // para que un niño nunca vea ni use VideoAPI o VideoApp.
  const isKidProfile = activeProfile?.isKid ?? false;
  const visibleServices = useMemo(
    () => servicesForProfile(isKidProfile),
    [isKidProfile],
  );
  // Línea "Servidor 1 · MovieMaster · …" construida desde la
  // lista visible: en niño son 3, en adulto 5.
  const serverNamesLine = visibleServices
    .map((s, i) => 'Servidor ' + (i + 1) + ' · ' + s.shortLabel)
    .join(' · ');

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
  // Etiqueta del idioma actual, solo para mostrarla junto al
  // servidor en la barra de TV. El idioma NO se cambia aquí
  // (v1.5.0): se ajusta en la ficha de Detalle y en Ajustes; el
  // estado `lang` solo construye la URL de MovieMaster.
  const langLabel =
    lang === 'SUB' ? 'Subtitulado' : lang === 'ESP' ? 'Español (España)' : 'Latino';
  // La posición guardada no cambia mientras el reproductor está
  // montado: se lee del prop, no de un ref (el lint prohíbe leer
  // refs durante el render).
  const resumePosition = initialPosition;
  // Texto del chip "Continuar desde": en VidRift el resume es real
  // (vidrift:resume con seek), así que el chip dice que salta al
  // minuto; en los demás servidores el reproductor empieza desde
  // el inicio y el chip lo dice claro (v1.3.0, honesto). El chip
  // sigue al servicio ACTIVO: si el usuario cambia de servidor,
  // el texto cambia con él.
  const resumeChipText =
    service === VIDRIFT && resumePosition > 0
      ? 'Continuar desde ' + fmtTime(resumePosition) + ' — saltando a ese minuto.'
      : 'Continuar desde ' +
        fmtTime(resumePosition) +
        ' — el reproductor empieza desde el inicio; usa su barra para saltar al minuto.';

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
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);
  useEffect(() => {
    audioPrefRef.current = settings.audioPref || 'LAT';
  }, [settings.audioPref]);
  useEffect(() => {
    qualityPrefRef.current = qualityPref;
  }, [qualityPref]);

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
      // v1.6.0: los puntitos de salud de las listas se pintan
      // desde este estado.
      setFailedIds(new Set(failed));
      const last = getLastGoodServer(map, key);
      // v1.5.0: el servicio efectivo tiene que estar en la lista
      // visible del perfil (un niño no usa VideoAPI/VideoApp):
      // si el inicial o el último bueno no están en la lista, se
      // cae al primer servidor visible (MovieMaster). La lista es
      // la del montaje: el perfil no cambia con el reproductor
      // abierto.
      const visibleIds = new Set(visibleServices.map((s) => s.id));
      let effective = initialServiceRef.current;
      if (!visibleIds.has(effective)) {
        effective = visibleServices[0].id;
      }
      if (
        last &&
        last !== initialServiceRef.current &&
        !failed.has(last) &&
        visibleIds.has(last)
      ) {
        effective = last;
      } else if (failed.has(effective)) {
        effective =
          visibleServices.find((s) => !failed.has(s.id))?.id || visibleServices[0].id;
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

  // Auto-ocultar los controles de TV (v1.6.0): 5 s sin tocar el
  // control. El temporizador se REINICIA con cada interacción
  // (cualquier tecla del control, foco o pulsación en la barra)
  // y se PAUSA mientras el foco esté en un botón de la barra:
  // en v1.5.0 se escondía a los 5 s aunque se estuviera
  // eligiendo servidor y había que ser rápido. Cada interacción
  // sube hideGen y el efecto vuelve a armar el temporizador.
  const bumpHideTimer = useCallback((): void => {
    setHideGen((g) => g + 1);
  }, []);
  // Foco dentro de la barra: entra un botón (onFocus) o sale el
  // último (onBlur). El contador aguanta el paso de un botón a
  // otro sin que la pausa se corte a la mitad.
  const onBarFocus = useCallback((): void => {
    barFocusCountRef.current += 1;
    setBarFocused(true);
    bumpHideTimer();
  }, [bumpHideTimer]);
  const onBarBlur = useCallback((): void => {
    barFocusCountRef.current = Math.max(0, barFocusCountRef.current - 1);
    if (barFocusCountRef.current === 0) {
      setBarFocused(false);
    }
    bumpHideTimer();
  }, [bumpHideTimer]);
  // Al ocultarse la barra, el contador de foco se reinicia: si
  // no, al reaparecer el temporizador quedaría pausado para
  // siempre por un foco que ya no existe. Se hace aquí, en el
  // mismo sitio que oculta la barra, no en un efecto (el lint
  // prohíbe setState síncrono en efectos).
  const hideControls = useCallback((): void => {
    barFocusCountRef.current = 0;
    setBarFocused(false);
    setControlsVisible(false);
  }, []);
  useEffect(() => {
    if (!tvFull || !controlsVisible || barFocused) {
      return undefined;
    }
    const timer = setTimeout(hideControls, HIDE_CONTROLS_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [tvFull, controlsVisible, barFocused, hideGen, hideControls]);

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
    setLoadErrorDetail(null);
    vidriftPausedRef.current = false;
    vidriftResumeSentRef.current = 0;
    // v1.6.0: el nuevo embed vuelve a pedir su estado y a
    // aplicar las preferencias de audio/calidad desde cero.
    vidriftStateRef.current = null;
    vidriftPrefsTriedRef.current = false;
    vidriftSpanishAudioRef.current = false;
    setAllFailed(false);
    setService(nextId);
    serviceRef.current = nextId;
  }, []);

  // Siguiente servidor no probado en esta sesión (modo Auto).
  // null = ya se probaron todos los visibles. Fase 3: también se
  // saltan los marcados como fallidos para este título. v1.5.0:
  // el orden es el de la lista visible del perfil. v1.6.0: si el
  // perfil prefiere audio latino, los candidatos se ordenan
  // poniendo primero los latinos (MovieMaster, VideoAPI,
  // VideoApp, VidRift, UnLimPlay): es preferencia de idioma, no
  // medición de velocidad.
  const nextUntriedService = useCallback(
    (current: string): string | null => {
      const tried = triedRef.current;
      const failed = failedRef.current;
      const baseOrder = visibleServices.map((s) => s.id);
      const order =
        audioPrefRef.current === 'LAT' ? sortServicesLatinoFirst(baseOrder) : baseOrder;
      const start = order.indexOf(current);
      for (let step = 1; step <= order.length; step += 1) {
        const candidate = order[(start + step) % order.length];
        if (!tried.has(candidate) && !failed.has(candidate)) {
          return candidate;
        }
      }
      return null;
    },
    [visibleServices],
  );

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

  // Detector de paro (v1.3.0 MovieMaster; v1.5.0 también VidRift):
  // si ya reproducía y pasan 10 s sin mm:time / vidrift:progress,
  // se avisa con botón para cambiar de servidor. NO se cambia
  // solo: un video en pausa tampoco manda mm:time y desde fuera
  // del embed no se distingue pausa de congelamiento. En VidRift
  // la pausa SÍ se distingue (vidrift:paused) y frena el aviso.
  useEffect(() => {
    if ((service !== MOVIEMASTER && service !== VIDRIFT) || !hasEvidence) {
      return undefined;
    }
    const id = setInterval(() => {
      // VidRift en pausa a propósito: no es un paro.
      if (vidriftPausedRef.current) {
        return;
      }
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
    // Si el video arrancó, cualquier detalle de error anterior
    // (p. ej. el reason de un wont-play) ya no vale.
    setLoadErrorDetail(null);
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
    // v1.6.0: se guarda también si era latino, para que el modo
    // Auto prefiera servidores latinos la próxima vez (ver
    // nextUntriedService). Solo se sabe seguro en MovieMaster
    // con lang=LAT y en VidRift cuando se aplicó audio en
    // español por postMessage.
    const latino =
      (current === MOVIEMASTER && langRef.current === 'LAT') ||
      (current === VIDRIFT && vidriftSpanishAudioRef.current);
    void saveLastGoodServer(lastGoodMapRef.current, key, current, latino).then((map) => {
      lastGoodMapRef.current = map;
    });
  }, [item, season, episode]);

  // Guarda el minuto cada 15 s de avance (igual que el web).
  // Solo actualiza el estado cuando cambia el segundo entero:
  // los eventos mm:time llegan varias veces por segundo (y
  // vidrift:progress cada 5 s) y cada setState re-renderizaba
  // todo el reproductor (lag en TV).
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
      // Enviar a TV: el receptor sirve este minuto en GET
      // /status para que el celular lo vea en directo.
      updateTvPlaybackStatus(posSec, durSec);
      if (pos - lastSavedRef.current >= 15) {
        lastSavedRef.current = pos;
        saveProgress(pos, dur);
      }
    },
    [markEvidence, saveProgress],
  );

  const closePlayer = useCallback((): void => {
    saveProgress(positionRef.current, durationRef.current);
    // Enviar a TV: el receptor deja de anunciar "reproduciendo".
    reportTvPlaybackStopped();
    onClose();
  }, [saveProgress, onClose]);

  // Tecla de menú del control en TV fullscreen: muestra U OCULTA
  // la barra de controles (v1.6.0: antes solo la mostraba; como
  // Atrás ahora cierra el reproductor, Menú es la forma de
  // esconder la barra sin salir). Las demás teclas (flechas, OK,
  // reproducir/pausa) NO se interceptan: se dejan pasar al
  // WebView para que las usen los controles del propio embed
  // (adelantar, pausar, saltar anuncios); si la barra está
  // visible, cualquier tecla reinicia su temporizador de
  // auto-ocultado (v1.6.0). Antes cualquier tecla mostraba los
  // controles y el foco se quedaba en H!Play.
  // useTVEventHandler existe en react-native-tvos 0.88.1,
  // verificado en node_modules; eventType es string:
  // 'up'/'down'/'left'/'right'/'select'/'playPause'/'menu'/...).
  // PENDIENTE: que las teclas lleguen de verdad al embed depende
  // de cada TV box y no está verificado en TV real (ver el
  // encabezado, v1.5.0). Si un box se tragara las teclas, el
  // respaldo es Menú (muestra la barra).
  // En celular no llegan eventos de TV y el manejador no hace nada.
  useTVEventHandler(
    useCallback(
      (evt: { eventType: string }): void => {
        if (layout !== 'full' || !isTV) {
          return;
        }
        if (evt.eventType === 'menu') {
          if (controlsVisibleRef.current) {
            hideControls();
          } else {
            setControlsVisible(true);
          }
        } else if (controlsVisibleRef.current) {
          bumpHideTimer();
        }
      },
      [layout, bumpHideTimer, hideControls],
    ),
  );

  // Atrás del sistema (botón Atrás de Android / del control de TV).
  // v1.6.0: Atrás CIERRA el reproductor (y guarda el minuto),
  // en TV y en celular. En v1.5.0 Atrás en TV solo alternaba la
  // barra y nunca cerraba: Toon no podía salir del reproductor
  // con el control (8 dic 2026). La barra se muestra/oculta con
  // la tecla Menú.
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

  // Envía el comando de resume a VidRift (seek real al segundo
  // guardado). DUDA DE FORMATO (ver encabezado v1.5.0-VidRift):
  // la doc del spike (§8.4) nombra 'vidrift:resume' pero no
  // detalla el campo del segundo ni si va como objeto o como
  // string JSON. Se manda como objeto con los dos nombres de
  // campo más probables (time y currentTime, el que usa el propio
  // evento vidrift:progress), con window.postMessage desde el
  // propio documento del embed (VidRift carga directo, sin marco:
  // postear a window dispara su propio listener). Si en TV real
  // el salto no ocurre, probar la forma string JSON o el campo
  // exacto de su doc.
  const sendVidriftResume = useCallback((seconds: number): void => {
    const payload = JSON.stringify({
      type: 'vidrift:resume',
      time: seconds,
      currentTime: seconds,
    });
    webRef.current?.injectJavaScript('window.postMessage(' + payload + ", '*'); true;");
    vidriftResumeSentRef.current += 1;
  }, []);

  // Envía un mensaje postMessage al embed de VidRift (v1.6.0):
  // get-state y set usan el mismo patrón que vidrift:resume
  // (window.postMessage desde el propio documento del embed, que
  // carga directo sin marco: postear a window dispara su propio
  // listener).
  const postToVidrift = useCallback((payload: Record<string, unknown>): void => {
    const json = JSON.stringify(payload);
    webRef.current?.injectJavaScript('window.postMessage(' + json + ", '*'); true;");
  }, []);

  // Aplica las preferencias de audio/calidad a VidRift con el
  // último vidrift:state (v1.6.0). Se llama al llegar el estado
  // y se reintenta en el siguiente progress si el `set` fue
  // rechazado con click-required (ver command-error): antes del
  // primer clic dentro del reproductor la doc solo acepta
  // `pause` y `get-state`. Si el título no trae pista en
  // español o no trae 720p, se deja lo que trae el
  // reproductor, sin romper nada. Solo se aplica una vez por
  // embed (vidriftPrefsTriedRef); al cambiar de servidor o
  // recargar se reinicia (ver changeService / handleLoadEnd).
  const applyVidriftPrefs = useCallback(
    (msg: VidriftMessage): void => {
      if (serviceRef.current !== VIDRIFT) {
        return;
      }
      if (vidriftPrefsTriedRef.current) {
        return;
      }
      vidriftPrefsTriedRef.current = true;
      // Calidad por etiqueta (doc: vidrift:set acepta quality
      // '720p' sin leer la lista). 'auto' es el valor de la
      // lista de calidades ({ value: 'auto', label: 'Auto' }).
      const q = qualityPrefRef.current === '720p' ? '720p' : 'auto';
      postToVidrift({ type: 'vidrift:set', quality: q });
      // Audio: el valor es opaco y el idioma solo está en la
      // etiqueta, así que se busca en la lista del estado.
      const audioPref = audioPrefRef.current;
      if (audioPref === 'LAT' || audioPref === 'ESP') {
        const audios = toVidriftList(msg.audios);
        const match = audios.find((a) => isSpanishAudioLabel(a.label));
        if (match) {
          const current = typeof msg.audio === 'string' ? msg.audio : '';
          if (match.value !== current) {
            postToVidrift({ type: 'vidrift:set', audio: match.value });
          }
          vidriftSpanishAudioRef.current = true;
        }
        // Sin coincidencia: el título no trae pista en español;
        // se deja la que trae el reproductor.
      }
      // SUB: los subtítulos ya van con sub=es en la URL; el
      // audio no se toca.
    },
    [postToVidrift],
  );

  // Pide el estado a VidRift (v1.6.0): la respuesta llega como
  // vidrift:state y se usa para aplicar las preferencias. Se
  // puede pedir antes del primer clic (la doc solo acepta
  // `pause` y `get-state` hasta entonces).
  const requestVidriftState = useCallback((): void => {
    postToVidrift({ type: 'vidrift:get-state' });
  }, [postToVidrift]);

  // Eventos de VidRift (v1.5.0). Solo se llama cuando el servicio
  // activo es VidRift (ver onMessage). Los mensajes que no son
  // nuestros ya se filtraron antes.
  const handleVidriftEvent = useCallback(
    (type: string, msg: VidriftMessage): void => {
      switch (type) {
        case 'vidrift:progress':
          handleTime(Number(msg.currentTime) || 0, Number(msg.duration) || 0);
          // Reintento de las preferencias (v1.6.0): si el `set`
          // fue rechazado con click-required, aquí el usuario ya
          // pulsó dentro del video y se puede volver a intentar.
          if (vidriftStateRef.current && !vidriftPrefsTriedRef.current) {
            applyVidriftPrefs(vidriftStateRef.current);
          }
          // Reintento del resume: si el progress sigue lejos del
          // minuto guardado, el seek no se aplicó (o el formato
          // no es el que espera); se reenvía una sola vez.
          if (
            resumePosition > 0 &&
            vidriftResumeSentRef.current < 2 &&
            (Number(msg.currentTime) || 0) < resumePosition - 10
          ) {
            sendVidriftResume(resumePosition);
          }
          return;
        case 'vidrift:paused':
          // En pausa a propósito: el detector de paro no debe avisar.
          vidriftPausedRef.current = true;
          if (stalledRef.current) {
            stalledRef.current = false;
            setStalled(false);
          }
          return;
        case 'vidrift:unpaused':
          vidriftPausedRef.current = false;
          lastMmTimeRef.current = Date.now();
          return;
        case 'vidrift:ui-visible':
          // El embed muestra sus controles: se oculta la barra de
          // H!Play (solo TV full) para no duplicar. Conservador:
          // ui-hidden NO la reabre (la muestra Menú), para
          // no pelearse con el auto-ocultado de 5 s.
          if (tvFull) {
            hideControls();
          }
          return;
        case 'vidrift:ui-hidden':
          // No reabre la barra: ver ui-visible arriba.
          return;
        case 'vidrift:ended':
          saveProgress(positionRef.current, durationRef.current);
          if (tvFull) {
            setControlsVisible(true);
          }
          return;
        case 'vidrift:exit':
          // Muestra la barra; no cierra solo.
          if (tvFull) {
            setControlsVisible(true);
          }
          return;
        case 'vidrift:fullscreen':
          // fs=parent: el fullscreen lo maneja el layout de
          // H!Play; se ignora.
          return;
        case 'vidrift:wont-play': {
          const reason =
            typeof msg.reason === 'string' && msg.reason ? msg.reason : '';
          if (autoModeRef.current && !hasEvidenceRef.current) {
            autoSwitchFrom(serviceRef.current);
          } else {
            // Manual, o ya había evidencia (fallo a mitad): se
            // muestra el error con el reason si viene. NO se
            // marca en el mapa de fallos de 7 días: eso es solo
            // para el botón "No funciona" explícito.
            setWebError(true);
            setLoadErrorDetail(
              'VidRift no puede reproducir este título' +
                (reason ? ': ' + reason : '') +
                '.',
            );
            if (tvFull) {
              setControlsVisible(true);
            }
          }
          return;
        }
        case 'vidrift:state':
          // Respuesta a get-state (v1.6.0): se guarda el estado
          // y se aplican audio en español y calidad 720p con
          // vidrift:set (ver applyVidriftPrefs). El estado se
          // reenvía solo cuando algo cambia, así que cada
          // llegada es una oportunidad de aplicar preferencias.
          vidriftStateRef.current = msg;
          applyVidriftPrefs(msg);
          return;
        case 'vidrift:command-error': {
          // v1.6.0: un `set` rechazado con click-required se
          // reintenta en el siguiente progress (el usuario ya
          // habrá pulsado dentro del video). Los demás errores
          // (invalid, not-ready, unavailable) no se reintentan:
          // el reproductor sigue con lo que trae.
          const reason = typeof msg.reason === 'string' ? msg.reason : '';
          if (reason === 'click-required') {
            vidriftPrefsTriedRef.current = false;
          }
          return;
        }
        default:
          return;
      }
    },
    [
      handleTime,
      sendVidriftResume,
      applyVidriftPrefs,
      resumePosition,
      saveProgress,
      autoSwitchFrom,
      tvFull,
      hideControls,
    ],
  );

  const onMessage = useCallback(
    (event: { nativeEvent: { data: string } }): void => {
      // El puente entrega data como string, pero los eventos de
      // VidRift pueden llegar como objeto ya parseado o como
      // string JSON: se manejan ambos con parseo defensivo. Los
      // mensajes que no son nuestros se ignoran, como antes.
      const raw: unknown = event.nativeEvent.data;
      let data: unknown;
      try {
        data = typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {
        return;
      }
      if (!data || typeof data !== 'object') {
        return;
      }
      const msg = data as VidriftMessage;
      if (msg.type === 'mm:time') {
        handleTime(Number(msg.currentTime) || 0, Number(msg.duration) || 0);
        return;
      }
      // VidRift: SOLO cuando el servicio activo es VidRift.
      if (typeof msg.type === 'string' && msg.type.indexOf('vidrift:') === 0) {
        if (serviceRef.current !== VIDRIFT) {
          return;
        }
        handleVidriftEvent(msg.type, msg);
      }
    },
    [handleTime, handleVidriftEvent],
  );

  // Idioma en la barra de TV (v1.6.0): cicla LAT/ESP/SUB. En TV
  // el control no entra a los menús internos del embed, así que
  // el cambio se hace desde H!Play, fuera del video:
  //  - MovieMaster: cambia `lang` y el embed recarga con el
  //    nuevo parámetro lang; se guarda la preferencia del perfil
  //    y la de este título.
  //  - VidRift: manda vidrift:set con la pista en español (o
  //    subtítulos en español si se pide SUB); si el título no
  //    trae pista en español, avisa y no cambia nada.
  //  - UnLimPlay, VideoAPI, VideoApp: sin parámetro documentado
  //    para el idioma: solo avisa que se elige dentro de su
  //    propio reproductor.
  const cycleLang = useCallback((): void => {
    const order = ['LAT', 'ESP', 'SUB'];
    const next = order[(order.indexOf(langRef.current) + 1) % order.length];
    const current = serviceRef.current;
    if (current === MOVIEMASTER) {
      setLang(next);
      langRef.current = next;
      void updateSettings({ audioPref: next });
      void applyTitlePref(item.type, item.id, { lang: next, subtitles: next === 'SUB' });
      // El cambio de `lang` reconstruye la URL de MovieMaster
      // (embedUrl): el WebView recarga con el nuevo idioma.
    } else if (current === VIDRIFT) {
      setLang(next);
      langRef.current = next;
      void updateSettings({ audioPref: next });
      if (next === 'SUB') {
        postToVidrift({ type: 'vidrift:set', subtitle: 'es' });
        setAutoNotice('Subtítulos en español activados en VidRift.');
      } else {
        const audios = toVidriftList(vidriftStateRef.current?.audios);
        const match = audios.find((a) => isSpanishAudioLabel(a.label));
        if (match) {
          postToVidrift({ type: 'vidrift:set', audio: match.value });
          vidriftSpanishAudioRef.current = true;
          setAutoNotice('Audio en español activado en VidRift.');
        } else {
          setAutoNotice(
            'VidRift no tiene pista de audio en español para este título.',
          );
        }
      }
    } else {
      setAutoNotice(
        'En ' +
          serviceById(current).shortLabel +
          ' el idioma se elige dentro de su propio reproductor.',
      );
    }
  }, [item, postToVidrift, updateSettings]);

  // Calidad en la barra de TV (v1.6.0): solo VidRift. Cicla
  // 720p/Auto con vidrift:set (quality por etiqueta, doc
  // oficial) y guarda la preferencia del perfil.
  const cycleVidriftQuality = useCallback((): void => {
    const next = qualityPrefRef.current === '720p' ? 'auto' : '720p';
    setQualityPref(next);
    qualityPrefRef.current = next;
    void updateSettings({ qualityPref: next });
    postToVidrift({ type: 'vidrift:set', quality: next === '720p' ? '720p' : 'auto' });
  }, [postToVidrift, updateSettings]);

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

  // Reintentar tras fallar todos los servidores visibles: se
  // olvidan los probados y se empieza de nuevo por el primero no
  // marcado como fallido (Fase 3).
  const retryAll = useCallback((): void => {
    const first =
      visibleServices.find((s) => !failedRef.current.has(s.id))?.id ||
      visibleServices[0].id;
    triedRef.current = new Set([first]);
    setAllFailed(false);
    setAutoNotice(null);
    changeService(first, null);
  }, [changeService, visibleServices]);

  // "No funciona" (Fase 3): marca el servicio actual como fallido
  // para este título, 7 días. En modo Auto se cambia solo al
  // siguiente no probado y no marcado; en manual se queda y el
  // usuario elige. El aviso se quita al cambiar de servidor.
  const markCurrentFailed = useCallback((): void => {
    const key = titleServerKey(item, season, episode);
    const current = serviceRef.current;
    const label = serviceById(current).shortLabel;
    failedRef.current = new Set([...failedRef.current, current]);
    // v1.6.0: los puntitos de salud se actualizan en el acto.
    setFailedIds(failedRef.current);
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

  // Carga del embed: en UnLimPlay, VideoAPI y VideoApp no hay
  // eventos de progreso, así que que la página cargue sin error
  // se toma como arranque (señal débil, ver el encabezado). En
  // MovieMaster la evidencia real llega con el primer mm:time, y
  // en VidRift con el primer vidrift:progress: para esos dos NO
  // se marca evidencia al cargar, así el modo Auto de 15 s
  // funciona con señal real.
  const handleLoadEnd = useCallback((): void => {
    setWebLoading(false);
    const current = serviceRef.current;
    if (current !== MOVIEMASTER && current !== VIDRIFT) {
      markEvidence();
    }
    // VidRift: se pide el estado para aplicar audio en español
    // y calidad 720p (v1.6.0), y el resume si hay minuto
    // guardado. El `set` puede ser rechazado con click-required
    // hasta el primer clic dentro del video: se reintenta en el
    // siguiente progress (ver handleVidriftEvent).
    if (current === VIDRIFT) {
      vidriftPrefsTriedRef.current = false;
      requestVidriftState();
      if (resumePosition > 0) {
        vidriftResumeSentRef.current = 0;
        sendVidriftResume(resumePosition);
      }
    }
  }, [markEvidence, resumePosition, requestVidriftState, sendVidriftResume]);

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
        {/* Área de video: SOLO el WebView. Los overlays de carga /
            error / "ningún servidor arrancó" cubren solo esta área
            mientras no hay video que ver. La barra de controles
            vive DEBAJO, como fila del layout, nunca encima. */}
        <View style={styles.tvFullVideo}>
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
              {loadErrorDetail ? (
                <Text style={styles.loadingText}>{loadErrorDetail}</Text>
              ) : null}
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
            // Con la barra oculta el foco es del WebView: las
            // teclas van a los controles del propio embed. Con la
            // barra visible el foco lo toma su primer botón
            // (Recargar). Cuando ningún servidor arrancó, el foco
            // lo toma el botón Reintentar del overlay, no el
            // WebView. PENDIENTE de verificar en TV real que las
            // teclas lleguen de verdad al embed en cada box.
            hasTVPreferredFocus={!controlsVisible && !allFailed}
          />
        </View>

        {/* Línea fina de progreso: franja de 4 px directamente
            debajo del video, fila del layout (no absoluta).
            Sin datos reales no pinta nada. */}
        <ThinProgress position={position} duration={duration} />

        {/* Barra de controles: fila normal del layout, NUNCA
            overlay sobre el video. Se monta de nuevo cada vez que
            aparece, así el primer botón (Recargar) toma el foco
            con hasTVPreferredFocus. */}
        {controlsVisible && !allFailed ? (
          <View style={styles.tvFullBar}>
            {/* Aviso breve del inicio: título + servidor +
                advertencia + chip "Continuar desde", como texto
                en la barra (no overlay). Se va a los 5 s o al
                haber evidencia de reproducción. */}
            {showIntro ? (
              <View style={styles.tvBarIntro}>
                <Text style={styles.tvBarIntroTitle} numberOfLines={1}>
                  {title}
                </Text>
                <Text style={styles.tvBarIntroLine}>
                  {activeService.label}
                  {service === MOVIEMASTER ? ' · ' + langLabel : ''}
                </Text>
                {activeService.warning ? (
                  <Text style={styles.tvBarIntroWarning}>{activeService.warning}</Text>
                ) : null}
                {resumePosition > 0 ? (
                  <Text style={styles.tvBarIntroResume}>{resumeChipText}</Text>
                ) : null}
              </View>
            ) : null}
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
                    selectServiceManual(nextServiceId(serviceRef.current, visibleServices));
                  }}
                  onFocus={onBarFocus}
                  onBlur={onBarBlur}>
                  <Text style={styles.ghostLabel}>Cambiar de servidor</Text>
                </TvPressable>
              </View>
            ) : null}
            <ProgressBar position={position} duration={duration} />
            <View style={styles.controls}>
              <TvPressable
                style={styles.ghostBtn}
                onPress={() => webRef.current?.reload()}
                onFocus={onBarFocus}
                onBlur={onBarBlur}
                hasTVPreferredFocus>
                <View style={styles.btnContent}>
                  <Ionicons name="refresh" size={18} color={colors.text} />
                  <Text style={styles.ghostLabel}>Recargar</Text>
                </View>
              </TvPressable>
              {visibleServices.map((s, index) => {
                const active = s.id === service;
                const failed = failedIds.has(s.id);
                return (
                  <TvPressable
                    key={s.id}
                    style={[styles.ghostBtn, active && styles.serverBtnActive]}
                    onPress={() => selectServiceManual(s.id)}
                    onFocus={onBarFocus}
                    onBlur={onBarBlur}>
                    <View style={styles.btnContent}>
                      {/* Puntito de salud (v1.6.0): verde = sin
                          fallos recientes para este título, ámbar
                          = marcado "No funciona" (7 días). */}
                      <View
                        style={[
                          styles.serverDot,
                          { backgroundColor: failed ? colors.healthAmber : colors.healthGreen },
                        ]}
                      />
                      <Text style={[styles.ghostLabel, active && styles.serverLabelActive]}>
                        Servidor {index + 1}
                      </Text>
                    </View>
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
                }}
                onFocus={onBarFocus}
                onBlur={onBarBlur}>
                <Text style={[styles.ghostLabel, autoMode && styles.serverLabelActive]}>
                  Auto: {autoMode ? 'sí' : 'no'}
                </Text>
              </TvPressable>
              {/* Idioma y Calidad (v1.6.0): fuera del video, porque
                  en TV el control no entra a los menús internos
                  del embed. Idioma cicla LAT/ESP/SUB (efecto real
                  en MovieMaster y VidRift; en los demás avisa que
                  se elige dentro de su reproductor). Calidad solo
                  en VidRift (720p/Auto por postMessage). */}
              <TvPressable
                style={styles.ghostBtn}
                onPress={cycleLang}
                onFocus={onBarFocus}
                onBlur={onBarBlur}>
                <Text style={styles.ghostLabel}>Idioma: {langLabel}</Text>
              </TvPressable>
              {service === VIDRIFT ? (
                <TvPressable
                  style={styles.ghostBtn}
                  onPress={cycleVidriftQuality}
                  onFocus={onBarFocus}
                  onBlur={onBarBlur}>
                  <Text style={styles.ghostLabel}>
                    Calidad: {qualityPref === '720p' ? '720p' : 'Auto'}
                  </Text>
                </TvPressable>
              ) : null}
              <TvPressable
                style={styles.ghostBtn}
                onPress={markCurrentFailed}
                onFocus={onBarFocus}
                onBlur={onBarBlur}>
                <View style={styles.btnContent}>
                  <Ionicons name="thumbs-down" size={18} color={colors.text} />
                  <Text style={styles.ghostLabel}>No funciona</Text>
                </View>
              </TvPressable>
              <TvPressable
                style={styles.ghostBtn}
                onPress={closePlayer}
                onFocus={onBarFocus}
                onBlur={onBarBlur}>
                <View style={styles.btnContent}>
                  <Ionicons name="close" size={18} color={colors.text} />
                  <Text style={styles.ghostLabel}>Cerrar</Text>
                </View>
              </TvPressable>
            </View>
            <Text style={styles.tvServerNames}>{serverNamesLine}</Text>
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
        <Text style={styles.resumeChip}>{resumeChipText}</Text>
      ) : null}

      <View style={styles.pickers}>
        <OptionRow
          label="Servidor:"
          options={visibleServices.map((s) => ({ value: s.id, label: s.shortLabel }))}
          selected={service}
          onSelect={(v) => selectServiceManual(String(v))}
          dots={Object.fromEntries(
            visibleServices.map((s) => [
              s.id,
              failedIds.has(s.id) ? colors.healthAmber : colors.healthGreen,
            ]),
          )}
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
              onPress={() => selectServiceManual(nextServiceId(service, visibleServices))}>
              <Text style={styles.ghostLabel}>Cambiar de servidor</Text>
            </Pressable>
          </View>
        ) : null}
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
            {loadErrorDetail ? (
              <Text style={styles.loadingText}>{loadErrorDetail}</Text>
            ) : null}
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

      <View style={styles.controlsPhone}>
        <Pressable style={styles.ghostBtnPhone} onPress={() => webRef.current?.reload()}>
          <View style={styles.btnContent}>
            <Ionicons name="refresh" size={18} color={colors.text} />
            <Text style={styles.ghostLabel}>Recargar</Text>
          </View>
        </Pressable>
        <Pressable
          style={styles.ghostBtnPhone}
          onPress={() => selectServiceManual(nextServiceId(service, visibleServices))}>
          <Text style={styles.ghostLabel}>Cambiar de servidor</Text>
        </Pressable>
        <Pressable style={styles.ghostBtnPhone} onPress={markCurrentFailed}>
          <View style={styles.btnContent}>
            <Ionicons name="thumbs-down" size={18} color={colors.text} />
            <Text style={styles.ghostLabel}>No funciona</Text>
          </View>
        </Pressable>
        <Pressable style={styles.ghostBtnPhone} onPress={closePlayer}>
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
  // Pantalla completa de TV (v1.5.0): COLUMNA — el área de video
  // es flex:1 y la barra de controles es una fila debajo, nunca
  // un overlay absoluto sobre el video.
  tvFullContainer: {
    flex: 1,
    backgroundColor: colors.black,
  },
  tvFullVideo: {
    flex: 1,
    backgroundColor: colors.black,
  },
  // Barra de controles de TV: fila normal del layout debajo del
  // video, con fondo negro sólido (antes era un overlay absoluto
  // semitransparente sobre el video).
  tvFullBar: {
    paddingHorizontal: screenPad,
    paddingTop: 12,
    paddingBottom: 20,
    backgroundColor: colors.black,
  },
  // Aviso breve del inicio (v1.5.0): vive como texto dentro de
  // la barra, no como overlay sobre el video. Se va solo a los
  // 5 s o al arrancar el video.
  tvBarIntro: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
  },
  tvBarIntroTitle: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 18,
  },
  tvBarIntroLine: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 4,
  },
  tvBarIntroWarning: {
    color: '#ffcc00',
    fontSize: 13,
    marginTop: 4,
    lineHeight: 18,
  },
  tvBarIntroResume: {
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
  // Línea fina de progreso (v1.5.0): franja de 4 px como fila
  // del layout directamente debajo del video, no absoluta.
  tvThinStrip: {
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  tvThinFill: {
    height: '100%',
    backgroundColor: colors.red,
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
    borderRadius: 999,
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
    borderRadius: sizes.cardRadius,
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
  // Barra de controles propia en celular (Neón cine): fondo
  // surfaceElevated con radio superior 16 y botones en píldora.
  // La barra de TV (tvFullBar + controls/ghostBtn) no se toca.
  controlsPhone: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    backgroundColor: colors.surfaceElevated,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 12,
  },
  ghostBtnPhone: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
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
  // Puntito de salud del servidor en la barra de TV (v1.6.0):
  // verde = sin fallos recientes para este título, ámbar =
  // marcado "No funciona" (7 días).
  serverDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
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
