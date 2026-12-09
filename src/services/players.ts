// Reproductores de video: constructores de URLs de embed.
// Cinco servicios, sin llaves ni tokens en ninguna URL.
// Port directo de ver-pelicula/src/services/players.js.
// Docs MovieMaster: https://api.moviemaster.lat/docs
// v1.6.0: se quitaron VidSrc y XXIKU (Toon, 8 dic 2026: VidSrc
// muchas veces no funciona; XXIKU solo tiene audio en inglés y
// va con delay). Quedan MovieMaster, UnLimPlay, VideoAPI,
// VideoApp y VidRift.

import type { TitleItem } from '../types';

// Servidor 1 · MovieMaster (predeterminado). Latino con lang=LAT.
export const MOVIEMASTER = 'moviemaster';

// Servidor 2 · UnLimPlay (respaldo).
export const UNLIMPLAY = 'unlimplay';

// Servidor 3 · VideoAPI (respaldo). Agregado en v1.5.0. Misma
// empresa que VideoApp (Servidor 4), otro dominio. Probado en
// Google TV por el proyecto TatoCine: 720p, latino. Su
// reproductor carga un script de anuncios emergentes, así que
// NO se ofrece en perfiles infantiles hasta verificar sus
// anuncios. Confirmado en el spike (spike-sololatino-cuevana.md
// §7): patrón exacto por ID de TMDB, con autoplay.
export const VIDEOAPI = 'videoapi';

// Servidor 4 · VideoApp (respaldo). Misma empresa que VideoAPI,
// respaldo en otro dominio. Patrón confirmado en el spike
// (§8.1): mismo patrón por ID de TMDB. Mismos anuncios
// emergentes que VideoAPI: tampoco se ofrece en perfiles
// infantiles. v1.6.0: se le añade autoplay=1 como a VideoAPI,
// experimental por confirmar en TV real (ver buildEmbedUrl).
export const VIDEOAPP = 'videoapp';

// Servidor 5 · VidRift (respaldo). Agregado en v1.5.0.
// Verificado en vivo con The Matrix (TMDB 603) el 2026-12-08:
// reproduce de verdad, subtítulos en español, sin captcha y
// sin anuncios visibles. Quirks: al cargar muestra "Loading
// Hindi" y arranca silenciado: el sonido se activa con el
// botón Unmute de su propio reproductor. El audio en latino NO
// está garantizado (en The Matrix no había pista en español,
// pero Toon encontró audio en español en la mayoría de títulos
// en celular, 8 dic 2026: depende del título y de la fuente).
// Su doc detalla un postMessage completo (vidrift:progress cada
// 5 s, vidrift:resume con seek real, vidrift:ui-visible /
// ui-hidden, vidrift:get-state / vidrift:state,
// vidrift:set), que es lo que PlayerView aprovecha para el
// progreso real, la sincronía de controles y el audio/calidad
// automáticos (ver spike §8.4). Espejo de reserva:
// embed.vidrift.in (mismo patrón; si se usara, hay que cambiar
// el event.origin en PlayerView). Sin anuncios vistos en la
// prueba en vivo, así que kidSafe: true.
export const VIDRIFT = 'vidrift';

// (v1.6.0: XXIKU se quitó: solo audio en inglés y con delay.
// Antes era el Servidor 7; ver el historial de git si hace falta.)

export interface ServiceInfo {
  id: string;
  label: string;
  shortLabel: string;
  note: string;
  warning: string | null;
  // true si el servicio es seguro para el perfil niño: sin
  // anuncios sin verificar. VideoAPI y VideoApp llevan false
  // por sus anuncios emergentes (ver spike §7-8).
  kidSafe: boolean;
}

export const SERVICES: ServiceInfo[] = [
  {
    id: MOVIEMASTER,
    label: 'Servidor 1 · MovieMaster',
    shortLabel: 'MovieMaster',
    note: 'Latino / ESP / SUB · En uso',
    warning: null,
    kidSafe: true,
  },
  {
    id: UNLIMPLAY,
    label: 'Servidor 2 · UnLimPlay',
    shortLabel: 'UnLimPlay',
    note: 'Respaldo · Puede congelarse al tocarlo en algunos dispositivos',
    warning:
      'UnLimPlay se ha congelado al tocarlo en algunos dispositivos (pantalla negra). Si te pasa, cierra con el botón Cerrar video y cambia a MovieMaster.',
    kidSafe: true,
  },
  {
    id: VIDEOAPI,
    label: 'Servidor 3 · VideoAPI',
    shortLabel: 'VideoAPI',
    note: 'Latino · Respaldo',
    warning:
      'VideoAPI puede mostrar anuncios emergentes antes del video; si molestan, cambia de servidor.',
    kidSafe: false,
  },
  {
    id: VIDEOAPP,
    label: 'Servidor 4 · VideoApp',
    shortLabel: 'VideoApp',
    note: 'Latino · Respaldo',
    warning:
      'VideoApp puede mostrar anuncios emergentes antes del video; si molestan, cambia de servidor.',
    kidSafe: false,
  },
  // (v1.6.0: antes estaba XXIKU como Servidor 7; se quitó el
  // 8 dic 2026: solo audio en inglés y con delay.)
  {
    id: VIDRIFT,
    label: 'Servidor 5 · VidRift',
    shortLabel: 'VidRift',
    note: 'Subtitulado · Progreso real',
    warning:
      'VidRift no tiene audio en latino garantizado (en algunos títulos sí hay pista en español); arranca silenciado, activa el sonido con el botón Unmute de su propio reproductor.',
    kidSafe: true,
  },
];

// Servicios que puede usar un perfil: adultos ven los 5, los
// niños solo los kidSafe (MovieMaster, UnLimPlay y VidRift).
// VideoAPI y VideoApp quedan fuera del perfil niño por sus
// anuncios emergentes sin verificar.
export const servicesForProfile = (isKid: boolean): ServiceInfo[] =>
  isKid ? SERVICES.filter((s) => s.kidSafe) : SERVICES;

export const isKidSafeService = (id: string): boolean =>
  SERVICES.some((s) => s.id === id && s.kidSafe);

// Idiomas que ofrece MovieMaster.
export const LANGS: { value: string; label: string }[] = [
  { value: 'LAT', label: 'Latino' },
  { value: 'ESP', label: 'Español (España)' },
  { value: 'SUB', label: 'Subtitulado' },
];

// URL exacta del embed para un título, servicio e idioma.
// `autoplay` solo se usa cuando el usuario ya tocó "Reproducir":
// MovieMaster documenta `autoplay` (autoplay=1 arranca el video al
// abrir el embed y basta un solo toque). UnLimPlay NO documenta
// ningún parámetro de autoplay: ahí su propio botón de reproducir
// sigue siendo necesario, no se inventa ningún parámetro.
export const buildEmbedUrl = (
  service: string,
  item: TitleItem,
  lang: string,
  season: number,
  episode: number,
  autoplay: boolean,
): string => {
  const id = item.id;
  if (service === UNLIMPLAY) {
    return item.type === 'tv'
      ? 'https://unlimplay.com/f/embed/tv/' + id + '/' + (season || 1) + '/' + (episode || 1)
      : 'https://unlimplay.com/f/embed/movie/' + id;
  }
  if (service === VIDEOAPI) {
    // VideoAPI: patrón confirmado en el spike §7 por ID de
    // TMDB, con autoplay=1 (como MovieMaster). Latino.
    return item.type === 'tv'
      ? 'https://videoapi.la/e/tv/' + id + '/' + (season || 1) + '/' + (episode || 1) + '?autoplay=1'
      : 'https://videoapi.la/e/movie/' + id + '?autoplay=1';
  }
  if (service === VIDEOAPP) {
    // VideoApp: mismo patrón que VideoAPI (misma empresa,
    // spike §8.1). v1.6.0: se le añade autoplay=1 igual que a
    // VideoAPI, EXPERIMENTAL por confirmar en TV real: en
    // TatoCine no lleva el parámetro y su reproductor podría
    // ignorarlo (entonces no rompe nada, solo no arranca solo)
    // o respetarlo (arranca solo como VideoAPI).
    return item.type === 'tv'
      ? 'https://videoapp.zip/e/tv/' + id + '/' + (season || 1) + '/' + (episode || 1) + '?autoplay=1'
      : 'https://videoapp.zip/e/movie/' + id + '?autoplay=1';
  }
  if (service === VIDRIFT) {
    // VidRift: patrón confirmado en vivo con The Matrix (TMDB
    // 603) el 2026-12-08 (spike §8.4). sub=es pone los
    // subtítulos en español al arrancar, uiScale=1.5 agranda
    // los controles para TV y exit=1 muestra la flecha Atrás
    // que avisa a la página. hide=server,cast,pip NO se usa:
    // escondería el selector de servidor, el cast y el PiP,
    // controles que el usuario sí necesita.
    // Autoplay (v1.6.0): la doc de VidRift dice que por defecto
    // ya hace autoplay silenciado y el sonido entra con la
    // primera interacción; NO se le pasa autoplay=0 y no hay
    // parámetro de autoplay con sonido, así que no se inventa
    // ninguno. En TV puede arrancar silenciado y necesitar un
    // toque/OK para el sonido (ver PlayerView).
    const params = '?sub=es&uiScale=1.5&exit=1';
    return item.type === 'tv'
      ? 'https://embed.vidrift.net/embed/tv/' + id + '/' + (season || 1) + '/' + (episode || 1) + params
      : 'https://embed.vidrift.net/embed/movie/' + id + params;
  }
  const langParam = '?lang=' + (lang || 'LAT') + (autoplay ? '&autoplay=1' : '');
  // skin=minimal (documentado en api.moviemaster.lat/docs): solo el
  // vídeo y un botón central, sin la ficha con título, datos y
  // sinopsis. Antes el embed mostraba su propia portada y H!Play
  // pintaba su encabezado encima: doble interfaz encimada en TV
  // (v1.2.0). Un valor desconocido lo ignora el reproductor, así
  // que si MovieMaster cambia los estilos, simplemente vuelve la
  // portada y no se rompe nada.
  // info=0 (también documentado, spike §8.5): oculta título,
  // datos y sinopsis de la portada. Es redundante con
  // skin=minimal, pero es un seguro extra gratis: si el
  // parámetro skin se ignorara alguna vez, info=0 seguiría
  // ocultando la ficha.
  const skinParam = '&skin=minimal&info=0';
  return item.type === 'tv'
    ? 'https://api.moviemaster.lat/e/tv/' + id + '/' + (season || 1) + '/' + (episode || 1) + langParam + skinParam
    : 'https://api.moviemaster.lat/e/movie/' + id + langParam + skinParam;
};

// Siguiente servicio en la lista dada (ciclo sobre esa lista).
// Por defecto cicla sobre los 5 servicios; el modo Auto con
// perfil niño pasa servicesForProfile(true) para ciclar solo
// entre los servidores permitidos. Antes el botón "Cambiar a…"
// solo alternaba entre dos; con varios servicios tiene que
// ciclar, si no los últimos quedaban inalcanzables desde el
// reproductor de TV, donde no se ven los selectores.
export const nextServiceId = (current: string, list: ServiceInfo[] = SERVICES): string => {
  const i = list.findIndex((s) => s.id === current);
  return list[(i + 1) % list.length].id;
};

// Orden de preferencia cuando el perfil pide audio latino
// (v1.6.0, modo Auto): MovieMaster es el único con latino
// garantizado (lang=LAT); VideoAPI y VideoApp van en su mayoría
// en latino (comprobado por Toon, 8 dic 2026); VidRift trae
// pista en español en muchos títulos, pero depende del título;
// UnLimPlay no tiene parámetro de idioma documentado y va al
// final. No es una medición de velocidad: es preferencia de
// idioma al elegir el siguiente servidor no probado.
export const LATINO_PREFERRED_ORDER: string[] = [
  MOVIEMASTER,
  VIDEOAPI,
  VIDEOAPP,
  VIDRIFT,
  UNLIMPLAY,
];

// Ordena una lista de ids de servicio poniendo primero los de
// LATINO_PREFERRED_ORDER; los que no están en ese orden quedan
// al final en su orden original.
export const sortServicesLatinoFirst = (ids: string[]): string[] => {
  const rank = (id: string): number => {
    const i = LATINO_PREFERRED_ORDER.indexOf(id);
    return i === -1 ? LATINO_PREFERRED_ORDER.length : i;
  };
  return [...ids].sort((a, b) => rank(a) - rank(b));
};

// MovieMaster, VideoAPI y VideoApp necesitan ir incrustados en
// un iframe (ver buildFramedEmbedHtml). UnLimPlay y VidRift
// cargan directo.
export const needsFramedEmbed = (service: string): boolean =>
  service === MOVIEMASTER || service === VIDEOAPI || service === VIDEOAPP;

// Página local que incrusta el embed dentro de un <iframe> con el
// mismo sandbox del web app. MovieMaster se niega a reproducir
// cuando su URL se carga como documento principal ("Este reproductor
// solo funciona incrustado", visto en el celular 6 dic 2026): en un
// WebView el embed ES el documento principal, así que se carga esta
// página local y dentro de ella el iframe con el embed. VideoAPI y
// VideoApp hacen lo mismo: sin Referer su página dice "La sesión
// del reproductor expiró" (spike §7-8), así que también van
// enmarcados. PENDIENTE: que la sesión de VideoAPI/VideoApp se
// cree bien dentro del WebView de TV real lo tiene que verificar
// Toon en TV; el iframe manda Referer, pero no está probado en
// TV real todavía. La URL solo
// lleva IDs numéricos de TMDB y el idioma (enum LAT/ESP/SUB), nada
// de entrada del usuario. Sin scripts: el reenvío de mm:time lo hace
// el injectedJavaScript del WebView (ver PlayerView). El iframe
// lleva allowfullscreen + allow fullscreen para que funcione el
// botón de pantalla completa del propio reproductor (Arturo lo pidió
// 6 dic 2026); el sandbox sigue bloqueando popunders y tomas de
// pantalla al primer toque.
export const buildFramedEmbedHtml = (embedUrl: string): string =>
  '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">'
  // 100vw/100vh + overflow hidden: el iframe llena TODO el
  // WebView. Antes era height:100% con html/body al 100%, que en
  // algunos WebView de TV colapsaba y el video quedaba en una
  // banda del 60% de la pantalla con negro alrededor.
  + '<style>html,body{margin:0;padding:0;background:#000;width:100vw;height:100vh;overflow:hidden}iframe{border:0;width:100vw;height:100vh;display:block}</style></head>'
  + '<body><iframe src="'
  + embedUrl
  + '" sandbox="allow-scripts allow-same-origin allow-forms allow-presentation" allow="encrypted-media; fullscreen" allowfullscreen></iframe></body></html>';

export const serviceById = (id: string): ServiceInfo =>
  SERVICES.find((s) => s.id === id) || SERVICES[0];

// Host del embed: el WebView solo deja navegar dentro de este host
// (ver PlayerView). Nada de abrir el video en el navegador: el
// video se ve solo dentro de la app y la fuente queda oculta.
export const embedHost = (service: string): string => {
  if (service === UNLIMPLAY) {
    return 'unlimplay.com';
  }
  if (service === VIDEOAPI) {
    return 'videoapi.la';
  }
  if (service === VIDEOAPP) {
    return 'videoapp.zip';
  }
  if (service === VIDRIFT) {
    return 'embed.vidrift.net';
  }
  return 'api.moviemaster.lat';
};
