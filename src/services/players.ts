// Reproductores de video: constructores de URLs de embed.
// Exactamente dos servicios, sin llaves ni tokens en ninguna URL.
// Port directo de ver-pelicula/src/services/players.js.
// Docs MovieMaster: https://api.moviemaster.lat/docs

import type { TitleItem } from '../types';

// Servicio 1 · MovieMaster (predeterminado). Latino con lang=LAT.
export const MOVIEMASTER = 'moviemaster';

// Servicio 2 · UnLimPlay (respaldo).
export const UNLIMPLAY = 'unlimplay';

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
    label: 'Servicio 1 · MovieMaster',
    shortLabel: 'MovieMaster',
    note: 'Latino / ESP / SUB · En uso',
    warning: null,
  },
  {
    id: UNLIMPLAY,
    label: 'Servicio 2 · UnLimPlay',
    shortLabel: 'UnLimPlay',
    note: 'Respaldo · Puede congelarse al tocarlo en algunos dispositivos',
    warning:
      'UnLimPlay se ha congelado al tocarlo en algunos dispositivos (pantalla negra). Si te pasa, cierra con el botón Cerrar video y cambia a MovieMaster.',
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
  const langParam = '?lang=' + (lang || 'LAT') + (autoplay ? '&autoplay=1' : '');
  return item.type === 'tv'
    ? 'https://api.moviemaster.lat/e/tv/' + id + '/' + (season || 1) + '/' + (episode || 1) + langParam
    : 'https://api.moviemaster.lat/e/movie/' + id + langParam;
};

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
  + '<style>html,body{margin:0;padding:0;background:#000;height:100%}iframe{border:0;width:100%;height:100%;display:block}</style></head>'
  + '<body><iframe src="'
  + embedUrl
  + '" sandbox="allow-scripts allow-same-origin allow-forms allow-presentation" allow="encrypted-media; fullscreen" allowfullscreen></iframe></body></html>';

export const serviceById = (id: string): ServiceInfo =>
  SERVICES.find((s) => s.id === id) || SERVICES[0];

// Host del embed: el WebView solo deja navegar dentro de este host
// (ver PlayerView). Nada de abrir el video en el navegador: el
// video se ve solo dentro de la app y la fuente queda oculta.
export const embedHost = (service: string): string =>
  service === UNLIMPLAY ? 'unlimplay.com' : 'api.moviemaster.lat';
