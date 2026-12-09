// Reproductores de video: constructores de URLs de embed.
// Tres servicios, sin llaves ni tokens en ninguna URL.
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

export interface ServiceInfo {
  id: string;
  label: string;
  shortLabel: string;
  note: string;
  warning: string | null;
}

export const SERVICES: ServiceInfo[] = [
  {
    id: MOVIEMASTER,
    label: 'Servidor 1 · MovieMaster',
    shortLabel: 'MovieMaster',
    note: 'Latino / ESP / SUB · En uso',
    warning: null,
  },
  {
    id: UNLIMPLAY,
    label: 'Servidor 2 · UnLimPlay',
    shortLabel: 'UnLimPlay',
    note: 'Respaldo · Puede congelarse al tocarlo en algunos dispositivos',
    warning:
      'UnLimPlay se ha congelado al tocarlo en algunos dispositivos (pantalla negra). Si te pasa, cierra con el botón Cerrar video y cambia a MovieMaster.',
  },
  {
    id: VIDSRC,
    label: 'Servidor 3 · VidSrc',
    shortLabel: 'VidSrc',
    note: 'Respaldo · Varios servidores por título',
    warning:
      'VidSrc no siempre tiene audio en latino: su audio suele ser original con subtítulos. Si no hay latino, cambia el idioma dentro de su reproductor o vuelve a MovieMaster.',
  },
];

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
  const langParam = '?lang=' + (lang || 'LAT') + (autoplay ? '&autoplay=1' : '');
  // skin=minimal (documentado en api.moviemaster.lat/docs): solo el
  // vídeo y un botón central, sin la ficha con título, datos y
  // sinopsis. Antes el embed mostraba su propia portada y H!Play
  // pintaba su encabezado encima: doble interfaz encimada en TV
  // (v1.2.0). Un valor desconocido lo ignora el reproductor, así
  // que si MovieMaster cambia los estilos, simplemente vuelve la
  // portada y no se rompe nada.
  const skinParam = '&skin=minimal';
  return item.type === 'tv'
    ? 'https://api.moviemaster.lat/e/tv/' + id + '/' + (season || 1) + '/' + (episode || 1) + langParam + skinParam
    : 'https://api.moviemaster.lat/e/movie/' + id + langParam + skinParam;
};

// Siguiente servicio en la lista (ciclo 1 → 2 → 3 → 1). Antes el
// botón "Cambiar a…" solo alternaba entre dos; con tres servicios
// tiene que ciclar, si no VidSrc quedaba inalcanzable desde el
// reproductor de TV, donde no se ven los selectores.
export const nextServiceId = (current: string): string => {
  const i = SERVICES.findIndex((s) => s.id === current);
  return SERVICES[(i + 1) % SERVICES.length].id;
};

// Solo MovieMaster necesita ir incrustado en un iframe (ver
// buildFramedEmbedHtml). UnLimPlay y VidSrc cargan directo.
export const needsFramedEmbed = (service: string): boolean => service === MOVIEMASTER;

// Página local que incrusta el embed dentro de un <iframe> con el
// mismo sandbox del web app. MovieMaster se niega a reproducir
// cuando su URL se carga como documento principal ("Este reproductor
// solo funciona incrustado", visto en el celular 6 dic 2026): en un
// WebView el embed ES el documento principal, así que se carga esta
// página local y dentro de ella el iframe con el embed. La URL solo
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
  return 'api.moviemaster.lat';
};
