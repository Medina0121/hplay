// Servicios de TMDB: toda la comunicación con api.themoviedb.org.
// La llave NUNCA se escribe en el código: viene de SecureStore (la
// pone el usuario en Ajustes) o, si no hay manual, de la variable de
// entorno EXPO_PUBLIC_TMDB_API_KEY que se inyecta al compilar (secreto
// de GitHub Actions, nunca en el repo). La manual manda sobre la
// incluida: borrar la manual vuelve a la incluida.
// Port de ver-pelicula/src/services/tmdb.js a TypeScript. La única
// diferencia real con el web es que la llave es asíncrona.

import type {
  EpisodeInfo,
  FullDetail,
  Genre,
  PageResult,
  PersonResult,
  TitleItem,
  TitleType,
  TrailerInfo,
  TvNextEpisode,
  WatchProvider,
  WatchProviders,
} from '../types';
import { getStoredKey, saveStoredKey } from './storage';

// Base de la API y de las imágenes de TMDB.
// Tamaños elegidos para el Mirati (1 GB RAM) y el celular: el
// póster se pide en w185 por defecto (las tarjetas miden 122-168
// px; w342 era el doble de píxel del necesario y cada pantalla
// cargaba decenas a la vez). w342 solo en la ficha de Detalle
// (su póster grande lo pide explícito) y el backdrop en w780
// (antes era "original", varios MB por imagen, y en la TV el
// héroe quedaba negro porque no terminaba de decodificar). Un
// solo tamaño por tipo = una sola descarga en caché para todas
// las pantallas.
export const TMDB_BASE = 'https://api.themoviedb.org/3';
export const IMG_W45 = 'https://image.tmdb.org/t/p/w45';
export const IMG_W185 = 'https://image.tmdb.org/t/p/w185';
export const IMG_W342 = 'https://image.tmdb.org/t/p/w342';
export const IMG_W500 = 'https://image.tmdb.org/t/p/w500';
export const IMG_W780 = 'https://image.tmdb.org/t/p/w780';
export const IMG_ORIGINAL = 'https://image.tmdb.org/t/p/original';

// Catálogo de ejemplo cuando no hay llave: IDs reales de TMDB.
export const FALLBACK_TITLES: TitleItem[] = [
  { id: 550, type: 'movie', title: 'Fight Club', year: '1999', rating: '8.4', poster: '/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg', backdrop: null, overview: 'Un empleado insomne y un vendedor de jabón fundan un club de pelea clandestino que se sale de control.' },
  { id: 354912, type: 'movie', title: 'Coco', year: '2017', rating: '8.2', poster: '/gGEsBPAijhVUFoiNpgZXqRVWJt2.jpg', backdrop: null, overview: 'Miguel viaja a la Tierra de los Muertos para descubrir la historia de su familia y su pasión por la música.' },
  { id: 969681, type: 'movie', title: 'Spider-Man: Brand New Day', year: '2026', rating: null, poster: null, backdrop: null, overview: 'La nueva película de Spider-Man.' },
  { id: 603, type: 'movie', title: 'Matrix', year: '1999', rating: '8.2', poster: '/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg', backdrop: null, overview: 'Un hacker descubre que la realidad que conoce es una simulación creada por máquinas.' },
  { id: 155, type: 'movie', title: 'Batman: El caballero de la noche', year: '2008', rating: '8.5', poster: '/qJ2tW6WMUDux911r6m7haRef0WH.jpg', backdrop: null, overview: 'Batman enfrenta al Joker, que sumerge a Ciudad Gótica en el caos.' },
  { id: 27205, type: 'movie', title: 'El origen (Inception)', year: '2010', rating: '8.4', poster: '/9gk7adHYeDvHkCSEqAvQNLV5Uge.jpg', backdrop: null, overview: 'Un ladrón que roba secretos de los sueños recibe el trabajo imposible: plantar una idea.' },
  { id: 1399, type: 'tv', title: 'Juego de tronos', year: '2011', rating: '8.5', poster: '/1XS1oqL89opfnbLl8WnZY1O1uJx.jpg', backdrop: null, overview: 'Nueve familias nobles luchan por el control de los Siete Reinos de Poniente.' },
];

// ---- Errores de TMDB ----
// 401 = llave incorrecta o vencida, 0 = sin red o sin respuesta.
export class TmdbError extends Error {
  status: number;
  isAuth: boolean;
  isNetwork: boolean;
  constructor(message: string, status: number) {
    super(message);
    this.status = status || 0;
    this.isAuth = status === 401;
    this.isNetwork = status === 0;
  }
}

const tmdbError = (message: string, status: number): TmdbError =>
  new TmdbError(message, status);

// ---- Llave de TMDB (SecureStore, con caché en memoria) ----
// Orden: 1) llave manual guardada, 2) llave incluida en la build
// (variable de entorno). Sin ninguna de las dos, no hay catálogo.
let cachedKey: string | null = null;

const envKey = (): string => (process.env.EXPO_PUBLIC_TMDB_API_KEY || '').trim();

export const hasEnvKey = (): boolean => envKey() !== '';

export const getKey = async (): Promise<string> => {
  if (cachedKey !== null) {
    return cachedKey;
  }
  const stored = await getStoredKey();
  cachedKey = stored || envKey();
  return cachedKey;
};

export const hasKey = async (): Promise<boolean> => Boolean(await getKey());

export const isV4Token = (key: string): boolean => key.startsWith('eyJ');

export const saveKey = async (key: string): Promise<string> => {
  const clean = await saveStoredKey(key);
  // Al borrar la manual, la caché vuelve a la incluida (si la hay).
  cachedKey = clean || envKey();
  return clean;
};

// Llamada a TMDB. v4 usa header Bearer; v3 usa ?api_key=.
// Acepta un AbortSignal para cancelar peticiones viejas (por
// ejemplo, cuando el usuario escribe rápido en el buscador).
export const tmdbFetch = async (
  path: string,
  params?: Record<string, string | number>,
  options?: { signal?: AbortSignal },
): Promise<any> => {
  const key = await getKey();
  if (!key) {
    throw tmdbError('Sin llave de TMDB', 0);
  }
  const query: Record<string, string> = {};
  Object.keys(params || {}).forEach((k) => {
    query[k] = String((params as Record<string, string | number>)[k]);
  });
  query.language = 'es-MX';
  const qs = Object.keys(query)
    .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(query[k]))
    .join('&');
  const url = TMDB_BASE + path + '?' + qs;
  const headers: Record<string, string> = { accept: 'application/json' };
  if (isV4Token(key)) {
    headers.Authorization = 'Bearer ' + key;
  }
  let res: Response;
  try {
    // v3 necesita api_key en la URL, no en headers.
    const finalUrl = isV4Token(key)
      ? url
      : url + '&api_key=' + encodeURIComponent(key);
    res = await fetch(finalUrl, { headers, signal: options?.signal });
  } catch (e: any) {
    if (e && e.name === 'AbortError') {
      throw e;
    }
    throw tmdbError('No se pudo conectar con TMDB. Revisa tu internet.', 0);
  }
  if (!res.ok) {
    if (res.status === 401) {
      throw tmdbError('TMDB rechazó la llave (401). Revisa la llave en Ajustes.', 401);
    }
    throw tmdbError('TMDB respondió ' + res.status, res.status);
  }
  return res.json();
};

// ---- Caché en memoria ----
// Los detalles y relacionados no cambian entre visitas: si se abre
// el mismo título dos veces, la segunda no vuelve a pedirlo.
const detailCache = new Map<string, FullDetail>();
const relatedCache = new Map<string, TitleItem[]>();
const episodesCache = new Map<string, EpisodeInfo[]>();
const videosCache = new Map<string, TrailerInfo | null>();
const nextEpisodeCache = new Map<number, TvNextEpisode>();
const providersCache = new Map<string, WatchProviders>();

// ---- Ayudas para normalizar datos ----
export const normalizeItem = (raw: any, type?: TitleType): TitleItem => ({
  id: raw.id,
  type: type || raw.media_type || (raw.first_air_date ? 'tv' : 'movie'),
  title: raw.title || raw.name || 'Sin título',
  year: ((raw.release_date || raw.first_air_date || '') + '').slice(0, 4) || (raw.year ? String(raw.year) : ''),
  rating: raw.vote_average ? Number(raw.vote_average).toFixed(1) : raw.rating ? String(raw.rating) : null,
  poster: raw.poster_path || raw.poster || null,
  backdrop: raw.backdrop_path || null,
  overview: raw.overview || '',
});

export const posterUrl = (path: string | null, size?: string): string =>
  path ? (size || IMG_W185) + path : '';

export const backdropUrl = (path: string | null, size?: string): string =>
  path ? (size || IMG_W780) + path : '';

export const pageResult = (data: any, type: TitleType): PageResult => ({
  items: (data.results || []).map((r: any) => normalizeItem(r, type)),
  page: data.page || 1,
  totalPages: data.total_pages || 1,
});

// Listas del catálogo principal (todas devuelven arrays normalizados).
export const getTrending = async (): Promise<TitleItem[]> => {
  const data = await tmdbFetch('/trending/all/week');
  return (data.results || []).map((r: any) => normalizeItem(r));
};

// Tendencias solo de películas: es lo que alimenta el Top 10.
export const getTrendingMovies = async (): Promise<TitleItem[]> => {
  const data = await tmdbFetch('/trending/movie/week');
  return (data.results || []).map((r: any) => normalizeItem(r, 'movie'));
};

// Descubrir por criterios (géneros, orden): base de las filas
// temáticas como "Ver en familia" o "Acción sin pausa".
export const getDiscover = async (params: Record<string, string>): Promise<TitleItem[]> => {
  const data = await tmdbFetch('/discover/movie', params);
  return (data.results || []).map((r: any) => normalizeItem(r, 'movie'));
};

export const getFamilyMovies = async (): Promise<TitleItem[]> =>
  getDiscover({ with_genres: '10751,16', sort_by: 'popularity.desc' });

export const getActionMovies = async (): Promise<TitleItem[]> =>
  getDiscover({ with_genres: '28', sort_by: 'popularity.desc' });

export const getComedyMovies = async (): Promise<TitleItem[]> =>
  getDiscover({ with_genres: '35', sort_by: 'popularity.desc' });

export const getPopularMovies = async (): Promise<TitleItem[]> => {
  const data = await tmdbFetch('/movie/popular');
  return (data.results || []).map((r: any) => normalizeItem(r, 'movie'));
};

export const getTopRatedMovies = async (): Promise<TitleItem[]> => {
  const data = await tmdbFetch('/movie/top_rated');
  return (data.results || []).map((r: any) => normalizeItem(r, 'movie'));
};

export const getNowPlaying = async (): Promise<TitleItem[]> => {
  const data = await tmdbFetch('/movie/now_playing');
  return (data.results || []).map((r: any) => normalizeItem(r, 'movie'));
};

export const getPopularTv = async (): Promise<TitleItem[]> => {
  const data = await tmdbFetch('/tv/popular');
  return (data.results || []).map((r: any) => normalizeItem(r, 'tv'));
};

// Listas paginadas para las cuadrículas densas con "Ver más".
export const getPopularMoviesPage = async (page: number): Promise<PageResult> => {
  const data = await tmdbFetch('/movie/popular', { page: page || 1 });
  return pageResult(data, 'movie');
};

export const getPopularTvPage = async (page: number): Promise<PageResult> => {
  const data = await tmdbFetch('/tv/popular', { page: page || 1 });
  return pageResult(data, 'tv');
};

export const getMovieGenres = async (): Promise<Genre[]> => {
  const data = await tmdbFetch('/genre/movie/list');
  return data.genres || [];
};

// Géneros de series: TMDB los separa de los de películas.
export const getTvGenres = async (): Promise<Genre[]> => {
  const data = await tmdbFetch('/genre/tv/list');
  return data.genres || [];
};

// Discover paginado (películas o series): base para las páginas de
// género y para cualquier filtro futuro.
export const getDiscoverPage = async (
  params: Record<string, string>,
  page: number,
  type: TitleType,
): Promise<PageResult> => {
  const path = type === 'tv' ? '/discover/tv' : '/discover/movie';
  const data = await tmdbFetch(path, { ...(params || {}), page: page || 1 });
  return pageResult(data, type);
};

export const getByGenrePage = async (
  genreId: number,
  page: number,
  type: TitleType,
): Promise<PageResult> =>
  getDiscoverPage({ with_genres: String(genreId), sort_by: 'popularity.desc' }, page, type);

export const searchTmdb = async (
  query: string,
  options?: { signal?: AbortSignal },
): Promise<TitleItem[]> => {
  const data = await tmdbFetch('/search/multi', { query, include_adult: 'false' }, options);
  return (data.results || [])
    .filter((r: any) => r.media_type === 'movie' || r.media_type === 'tv')
    .map((r: any) => normalizeItem(r));
};

// Detalle completo: ficha + reparto (top 8) + temporadas si es serie.
// Con caché: abrir el mismo título dos veces no refetchea.
export const getDetails = async (type: TitleType, id: number): Promise<FullDetail> => {
  const cacheKey = type + ':' + id;
  const cached = detailCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const base = type === 'tv' ? '/tv/' : '/movie/';
  const detail = await tmdbFetch(base + id);
  const credits = await tmdbFetch(base + id + '/credits').catch(() => ({ cast: [] }));
  const full: FullDetail = {
    ...normalizeItem(detail, type),
    genres: (detail.genres || []).map((g: any) => g.name),
    genreIds: (detail.genres || []).map((g: any) => g.id),
    runtime: detail.runtime || null,
    episodeRuntime: (detail.episode_run_time || [])[0] || null,
    numberOfSeasons: detail.number_of_seasons || null,
    seasons: (detail.seasons || []).map((s: any) => ({
      season_number: s.season_number,
      name: s.name,
      episode_count: s.episode_count,
    })),
    cast: (credits.cast || []).slice(0, 8).map((c: any) => c.name),
  };
  detailCache.set(cacheKey, full);
  return full;
};

// Títulos relacionados: recomendaciones de TMDB y, si no hay,
// títulos similares. Con caché, sin duplicar el título actual.
export const getRelated = async (type: TitleType, id: number): Promise<TitleItem[]> => {
  const cacheKey = type + ':' + id;
  const cached = relatedCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const base = type === 'tv' ? '/tv/' : '/movie/';
  let items: TitleItem[] = [];
  try {
    const recs = await tmdbFetch(base + id + '/recommendations');
    items = (recs.results || []).map((r: any) => normalizeItem(r, type));
  } catch {
    items = [];
  }
  if (items.length === 0) {
    try {
      const sim = await tmdbFetch(base + id + '/similar');
      items = (sim.results || []).map((r: any) => normalizeItem(r, type));
    } catch {
      items = [];
    }
  }
  const related = items.filter((r) => r.id !== id).slice(0, 12);
  relatedCache.set(cacheKey, related);
  return related;
};

// Episodios de una temporada de una serie. Con caché por temporada.
export const getSeasonEpisodes = async (
  tvId: number,
  seasonNumber: number,
): Promise<EpisodeInfo[]> => {
  const cacheKey = tvId + ':' + seasonNumber;
  const cached = episodesCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const data = await tmdbFetch('/tv/' + tvId + '/season/' + seasonNumber);
  const eps: EpisodeInfo[] = (data.episodes || []).map((e: any) => ({
    episode_number: e.episode_number,
    name: e.name || 'Episodio ' + e.episode_number,
  }));
  episodesCache.set(cacheKey, eps);
  return eps;
};

// ---- Fase 2 (v1.4.0): vídeos, personas y próximos episodios ----

// Tráiler preferido de YouTube: oficial y tipo Trailer primero; si
// no hay Trailer, un Teaser (también oficial primero). Con caché en
// memoria como getRelated. La fase 3 lo usará para el tráiler del
// héroe en TV; aquí solo se expone el dato.
export const getVideos = async (type: TitleType, id: number): Promise<TrailerInfo | null> => {
  const cacheKey = type + ':' + id;
  const cached = videosCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }
  const base = type === 'tv' ? '/tv/' : '/movie/';
  const data = await tmdbFetch(base + id + '/videos');
  const videos: any[] = (data.results || []).filter((v: any) => v.site === 'YouTube' && v.key);
  const pick =
    videos.find((v) => v.type === 'Trailer' && v.official) ||
    videos.find((v) => v.type === 'Trailer') ||
    videos.find((v) => v.type === 'Teaser' && v.official) ||
    videos.find((v) => v.type === 'Teaser') ||
    null;
  const trailer: TrailerInfo | null = pick
    ? { key: pick.key, site: pick.site, name: pick.name || 'Tráiler' }
    : null;
  videosCache.set(cacheKey, trailer);
  return trailer;
};

// "Dónde ver" (v1.7.0, Ola 4D): proveedores de México (MX,
// datos JustWatch) por tipo: flatrate = streaming, rent =
// alquiler, buy = compra. Solo informativo; si TMDB no trae
// nada para ese título, los tres grupos quedan vacíos y la
// sección no se muestra. Con caché en memoria como getRelated.
// Solo se devuelven proveedores con logo: sin logo no hay nada
// que pintar en la ficha.
export const getWatchProviders = async (type: TitleType, id: number): Promise<WatchProviders> => {
  const cacheKey = type + ':' + id;
  const cached = providersCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const base = type === 'tv' ? '/tv/' : '/movie/';
  const data = await tmdbFetch(base + id + '/watch/providers');
  const mx = (data.results || {}).MX || {};
  const pick = (list: any[]): WatchProvider[] =>
    (list || [])
      .filter((p: any) => p.logo_path)
      .map((p: any) => ({
        id: p.provider_id,
        name: p.provider_name || '',
        logo: p.logo_path || null,
      }));
  const providers: WatchProviders = {
    flatrate: pick(mx.flatrate),
    rent: pick(mx.rent),
    buy: pick(mx.buy),
  };
  providersCache.set(cacheKey, providers);
  return providers;
};

// Búsqueda de personas (actores/actrices) por nombre: devuelve cada
// persona con sus títulos conocidos normalizados (solo movie/tv).
export const searchPerson = async (query: string): Promise<PersonResult[]> => {
  const data = await tmdbFetch('/search/person', { query, include_adult: 'false' });
  return (data.results || []).map((p: any) => ({
    id: p.id,
    name: p.name || 'Sin nombre',
    photo: p.profile_path || null,
    knownFor: ((p.known_for || []) as any[])
      .filter((k: any) => k.media_type === 'movie' || k.media_type === 'tv')
      .map((k: any) => normalizeItem(k)),
  }));
};

// Próximo episodio de una serie: nombre de la serie + su
// next_episode_to_air (null si no hay anunciado). Con caché en
// memoria: la fila de Inicio lo consulta al abrir la app.
export const getTvNextEpisode = async (id: number): Promise<TvNextEpisode> => {
  const cached = nextEpisodeCache.get(id);
  if (cached) {
    return cached;
  }
  const data = await tmdbFetch('/tv/' + id);
  const next = data.next_episode_to_air;
  const result: TvNextEpisode = {
    id: data.id || id,
    name: data.name || 'Serie',
    next: next
      ? {
          air_date: next.air_date || '',
          episode_number: next.episode_number,
          season_number: next.season_number,
          name: next.name || '',
        }
      : null,
  };
  nextEpisodeCache.set(id, result);
  return result;
};
