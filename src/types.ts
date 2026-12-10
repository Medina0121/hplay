// Tipos compartidos de H!Play (app nativa).
// Espejo de los tipos del web app (ver-pelicula/src/services),
// adaptados a TypeScript. Sin `function`: solo arrow functions.

export type TitleType = 'movie' | 'tv';

export interface TitleItem {
  id: number;
  type: TitleType;
  title: string;
  year: string;
  rating: string | null;
  poster: string | null;
  backdrop: string | null;
  overview: string;
}

export interface SeasonInfo {
  season_number: number;
  name: string;
  episode_count: number;
}

export interface EpisodeInfo {
  episode_number: number;
  name: string;
}

export interface FullDetail extends TitleItem {
  genres: string[];
  genreIds: number[];
  runtime: number | null;
  episodeRuntime: number | null;
  numberOfSeasons: number | null;
  seasons: SeasonInfo[];
  cast: string[];
}

export interface Genre {
  id: number;
  name: string;
}

export interface PageResult {
  items: TitleItem[];
  page: number;
  totalPages: number;
}

export interface HistoryEntry {
  id: number;
  type: TitleType;
  title: string;
  poster: string | null;
  season: number;
  episode: number;
  position: number;
  duration: number;
  lastWatched: string;
}

export interface MyListEntry {
  id: number;
  type: TitleType;
  title: string;
  poster: string | null;
  year: string;
  addedAt: string;
}

export interface Settings {
  service: string;
  // Idioma guardado por título / heredado (v1.3.0-1.4.0). La
  // preferencia de audio del perfil es `audioPref` (v1.6.0);
  // `lang` se mantiene por compatibilidad con ajustes ya
  // guardados y con las preferencias por título.
  lang: string;
  // Preferencia de audio del perfil (v1.6.0): 'LAT' | 'ESP' |
  // 'SUB'. MovieMaster la usa en su parámetro lang; VidRift la
  // usa para elegir pista de audio en español por postMessage;
  // VideoAPI, VideoApp y UnLimPlay no tienen parámetro
  // documentado para esto: ahí el idioma se elige dentro de su
  // propio reproductor.
  audioPref: string;
  // Calidad preferida del perfil (v1.6.0): '720p' | 'auto'.
  // Solo VidRift la acepta por postMessage (vidrift:set con
  // quality '720p' o 'auto'); los demás servicios usan su
  // calidad adaptativa o su menú interno.
  qualityPref: string;
  // Modo bajo datos (v1.4.0, Fase 1): pósters en w185 en vez de
  // w342 y sin precargas extra. La fase 3 lo usará también para
  // desactivar el autoplay de tráilers.
  lowData: boolean;
}

export interface Profile {
  id: string;
  name: string;
  emoji: string;
  color: string;
  isKid: boolean;
}

export interface PlaybackTarget {
  item: TitleItem;
  season: number;
  episode: number;
  service: string;
  lang: string;
}

// Tráiler preferido de un título (Fase 2, v1.4.0): solo YouTube.
export interface TrailerInfo {
  key: string;
  site: string;
  name: string;
}

// Persona (actor/actriz) con sus títulos conocidos (Fase 2).
export interface PersonResult {
  id: number;
  name: string;
  photo: string | null;
  knownFor: TitleItem[];
}

// Próximo episodio de una serie (Fase 2).
export interface NextEpisodeInfo {
  air_date: string;
  episode_number: number;
  season_number: number;
  name: string;
}

// Proveedores de "Dónde ver" (TMDB/JustWatch, v1.7.0): solo
// informativo en la ficha, sin navegación. logo es el logo_path
// de TMDB (null si no trae).
export interface WatchProvider {
  id: number;
  name: string;
  logo: string | null;
}

// Proveedores de México (MX) por tipo: flatrate = streaming,
// rent = alquiler, buy = compra.
export interface WatchProviders {
  flatrate: WatchProvider[];
  rent: WatchProvider[];
  buy: WatchProvider[];
}

export interface TvNextEpisode {
  id: number;
  name: string;
  next: NextEpisodeInfo | null;
}
