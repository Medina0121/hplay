// Reproductores de video: constructores de URLs de embed.
// Siete servicios, sin llaves ni tokens en ninguna URL.
// Port directo de ver-pelicula/src/services/players.js.
// Docs MovieMaster: https://api.moviemaster.lat/docs
// VidSrc: formato /v2/embed/movie/{tmdbId} y
// /v2/embed/tv/{tmdbId}/{season}/{episode} (verificado dic 2026).

import type { TitleItem } from '../types';

// Servidor 1 · MovieMaster (predeterminado). Latino con lang=LAT.
export const MOVIEMASTER = 'moviemaster';

// Servidor 2 · UnLimPlay (respaldo).
export const UNLIMPLAY = 'unlimplay';

// Servidor 3 · VidSrc (respaldo). Agregado en v1.2.0 porque los
// dos primeros a veces van lentos o se traban: el contenido no
// está en H!Play, está en servicios de terceros, así que la única
// defensa real es tener otro servidor al que cambiar sin salir
// de la app. VidSrc agrega varias fuentes por título y cambia
// entre ellas dentro de su propio reproductor. HONESTO: su audio
// es original con subtítulos en varios idiomas y NO siempre hay
// pista en latino; si no hay latino, usa SUB dentro de VidSrc o
// vuelve a MovieMaster. No se promete latino en este servicio.
export const VIDSRC = 'vidsrc';

// Servidor 4 · VideoAPI (respaldo). Agregado en v1.5.0. Misma
// empresa que VideoApp (Servidor 5), otro dominio. Probado en
// Google TV por el proyecto TatoCine: 720p, latino. Su
// reproductor carga un script de anuncios emergentes, así que
// NO se ofrece en perfiles infantiles hasta verificar sus
// anuncios. Confirmado en el spike (spike-sololatino-cuevana.md
// §7): patrón exacto por ID de TMDB, con autoplay.
export const VIDEOAPI = 'videoapi';

// Servidor 5 · VideoApp (respaldo). Misma empresa que VideoAPI,
// respaldo en otro dominio. Patrón confirmado en el spike
// (§8.1): mismo patrón por ID de TMDB pero SIN autoplay (en
// TatoCine no lleva el parámetro). Mismos anuncios emergentes
// que VideoAPI: tampoco se ofrece en perfiles infantiles.
export const VIDEOAPP = 'videoapp';

// Servidor 6 · VidRift (respaldo). Agregado en v1.5.0.
// Verificado en vivo con The Matrix (TMDB 603) el 2026-12-08:
// reproduce de verdad, subtítulos en español, sin captcha y
// sin anuncios visibles. Quirks: al cargar muestra "Loading
// Hindi" y arranca silenciado: el sonido se activa con el
// botón Unmute de su propio reproductor. NO tiene audio en
// latino (solo subtítulos en español). Su doc detalla un
// postMessage completo (vidrift:progress cada 5 s,
// vidrift:resume con seek real, vidrift:ui-visible/ui-hidden),
// que es lo que PlayerView aprovecha para el progreso real y
// la sincronía de controles (ver spike §8.4). Espejo de
// reserva: embed.vidrift.in (mismo patrón; si se usara, hay
// que cambiar el event.origin en PlayerView). Sin anuncios
// vistos en la prueba en vivo, así que kidSafe: true.
export const VIDRIFT = 'vidrift';

// Servidor 7 · XXIKU (respaldo). Agregado en v1.5.0.
// Verificado en vivo con The Matrix (TMDB 603) el 2026-12-08:
// reproduce, subtítulos en español (26 opciones), sin
// captcha. Arranque algo torpe: los primeros clics en play
// no lo iniciaron. Muestra un anuncio inicial con "Skip ad":
// kidSafe: false (anuncio sin verificar). NO tiene audio en
// latino (solo subtítulos en español). 62 servidores por
// título; ?best=1 empieza en el más rápido y ?auto=1 salta
// los que no responden (spike §8.4).
export const XXIKU = 'xxiku';

export interface ServiceInfo {
  id: string;
  label: string;
  shortLabel: string;
  note: string;
  warning: string | null;
  // true si el servicio es seguro para el perfil niño: sin
  // anuncios sin verificar. VideoAPI y VideoApp llevan false
  // por sus anuncios emergentes (ver spike §7-8) y XXIKU por
  // su anuncio inicial con "Skip ad".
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
    id: VIDSRC,
    label: 'Servidor 3 · VidSrc',
    shortLabel: 'VidSrc',
    note: 'Respaldo · Varios servidores por título',
    warning:
      'VidSrc no siempre tiene audio en latino: su audio suele ser original con subtítulos. Si no hay latino, cambia el idioma dentro de su reproductor o vuelve a MovieMaster.',
    kidSafe: true,
  },
  {
    id: VIDEOAPI,
    label: 'Servidor 4 · VideoAPI',
    shortLabel: 'VideoAPI',
    note: 'Latino · Respaldo',
    warning:
      'VideoAPI puede mostrar anuncios emergentes antes del video; si molestan, cambia de servidor.',
    kidSafe: false,
  },
  {
    id: VIDEOAPP,
    label: 'Servidor 5 · VideoApp',
    shortLabel: 'VideoApp',
    note: 'Latino · Respaldo',
    warning:
      'VideoApp puede mostrar anuncios emergentes antes del video; si molestan, cambia de servidor.',
    kidSafe: false,
  },
  {
    id: VIDRIFT,
    label: 'Servidor 6 · VidRift',
    shortLabel: 'VidRift',
    note: 'Subtitulado · Progreso real',
    warning:
      'VidRift no tiene audio en latino (solo subtítulos en español); arranca silenciado, activa el sonido con el botón Unmute de su propio reproductor.',
    kidSafe: true,
  },
  {
    id: XXIKU,
    label: 'Servidor 7 · XXIKU',
    shortLabel: 'XXIKU',
    note: 'Subtitulado · Respaldo',
    warning:
      'XXIKU no tiene audio en latino (solo subtítulos en español) y muestra un anuncio inicial con "Skip ad".',
    kidSafe: false,
  },
];

// Servicios que puede usar un perfil: adultos ven los 7, los
// niños solo los kidSafe (MovieMaster, UnLimPlay, VidSrc y
// VidRift). VideoAPI y VideoApp quedan fuera del perfil niño
// por sus anuncios emergentes sin verificar, y XXIKU por su
// anuncio inicial.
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
  if (service === VIDSRC) {
    // VidSrc no documenta autoplay ni idioma por URL: no se
    // inventan parámetros. Su reproductor trae su propio botón
    // de play y su selector de servidor/idioma dentro.
    return item.type === 'tv'
      ? 'https://vidsrc.cc/v2/embed/tv/' + id + '/' + (season || 1) + '/' + (episode || 1)
      : 'https://vidsrc.cc/v2/embed/movie/' + id;
  }
  if (service === VIDEOAPI) {
    // VideoAPI: patrón confirmado en el spike §7 por ID de
    // TMDB, con autoplay=1 (como MovieMaster). Latino.
    return item.type === 'tv'
      ? 'https://videoapi.la/e/tv/' + id + '/' + (season || 1) + '/' + (episode || 1) + '?autoplay=1'
      : 'https://videoapi.la/e/movie/' + id + '?autoplay=1';
  }
  if (service === VIDEOAPP) {
    // VideoApp: mismo patrón que VideoAPI pero SIN autoplay
    // (en TatoCine no lleva el parámetro, spike §8.1).
    return item.type === 'tv'
      ? 'https://videoapp.zip/e/tv/' + id + '/' + (season || 1) + '/' + (episode || 1)
      : 'https://videoapp.zip/e/movie/' + id;
  }
  if (service === VIDRIFT) {
    // VidRift: patrón confirmado en vivo con The Matrix (TMDB
    // 603) el 2026-12-08 (spike §8.4). sub=es pone los
    // subtítulos en español al arrancar, uiScale=1.5 agranda
    // los controles para TV y exit=1 muestra la flecha Atrás
    // que avisa a la página. hide=server,cast,pip NO se usa:
    // escondería el selector de servidor, el cast y el PiP,
    // controles que el usuario sí necesita.
    const params = '?sub=es&uiScale=1.5&exit=1';
    return item.type === 'tv'
      ? 'https://embed.vidrift.net/embed/tv/' + id + '/' + (season || 1) + '/' + (episode || 1) + params
      : 'https://embed.vidrift.net/embed/movie/' + id + params;
  }
  if (service === XXIKU) {
    // XXIKU: patrón confirmado en vivo con The Matrix (TMDB
    // 603) el 2026-12-08 (spike §8.4). ?best=1 empieza en el
    // servidor más rápido y ?auto=1 salta los que no responden.
    const params = '?best=1&auto=1';
    return item.type === 'tv'
      ? 'https://player.xxiku.com/embed/tv/' + id + '/' + (season || 1) + '/' + (episode || 1) + params
      : 'https://player.xxiku.com/embed/movie/' + id + params;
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
// Por defecto cicla sobre los 7 servicios; el modo Auto con
// perfil niño pasa servicesForProfile(true) para ciclar solo
// entre los servidores permitidos. Antes el botón "Cambiar a…"
// solo alternaba entre dos; con varios servicios tiene que
// ciclar, si no los últimos quedaban inalcanzables desde el
// reproductor de TV, donde no se ven los selectores.
export const nextServiceId = (current: string, list: ServiceInfo[] = SERVICES): string => {
  const i = list.findIndex((s) => s.id === current);
  return list[(i + 1) % list.length].id;
};

// MovieMaster, VideoAPI y VideoApp necesitan ir incrustados en
// un iframe (ver buildFramedEmbedHtml). UnLimPlay, VidSrc,
// VidRift y XXIKU cargan directo.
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
  if (service === VIDSRC) {
    return 'vidsrc.cc';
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
  if (service === XXIKU) {
    return 'player.xxiku.com';
  }
  return 'api.moviemaster.lat';
};
