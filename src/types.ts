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
  lang: string;
}

export interface PlaybackTarget {
  item: TitleItem;
  season: number;
  episode: number;
  service: string;
  lang: string;
}
