// Cine libre: películas clásicas de Archive.org (archive.org).
//
// HONESTO: esto es cine clásico y de dominio público (colección
// feature_films), NO estrenos, y el contenido en español es
// limitado. No hay llave ni cuenta: la API pública de Archive.org
// es abierta. Los mp4 se reproducen directo con expo-video, sin
// pasar por MovieMaster ni los otros servicios.
//
// OJO: un intento anterior de leer el `_files.xml` de Archive.org
// dio 403 del crawler. NO se usa esa ruta: la lista de archivos
// sale del metadata API (`https://archive.org/metadata/{id}`),
// que sí responde.

import AsyncStorage from '@react-native-async-storage/async-storage';

export interface ArchiveFilm {
  identifier: string;
  title: string;
  year: string;
}

const SEARCH_BASE = 'https://archive.org/advancedsearch.php';
const METADATA_BASE = 'https://archive.org/metadata/';
const DOWNLOAD_BASE = 'https://archive.org/download/';

// Coincidencias título -> película, con caducidad de 7 días.
const MATCH_CACHE_KEY = 'hplay_archive_match';
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface CachedMatch {
  match: ArchiveFilm | null;
  at: number;
}

type MatchCache = Record<string, CachedMatch>;

const FETCH_TIMEOUT_MS = 10000;

const fetchJson = async (url: string): Promise<any> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error('Archive.org respondió ' + res.status);
    }
    return res.json();
  } finally {
    clearTimeout(timer);
  }
};

// Query base: solo largometrajes de la colección de cine, con mp4.
const BASE_QUERY =
  'collection:(feature_films) AND mediatype:movies AND format:(MPEG4)';

const searchUrl = (q: string, rows: number): string => {
  const params = new URLSearchParams();
  params.set('q', q);
  params.append('fl[]', 'identifier');
  params.append('fl[]', 'title');
  params.append('fl[]', 'year');
  params.append('sort[]', 'downloads desc');
  params.set('rows', String(rows));
  params.set('output', 'json');
  return SEARCH_BASE + '?' + params.toString();
};

const toFilm = (doc: any): ArchiveFilm | null => {
  if (!doc || typeof doc.identifier !== 'string' || !doc.identifier) {
    return null;
  }
  return {
    identifier: doc.identifier,
    title: typeof doc.title === 'string' && doc.title ? doc.title : doc.identifier,
    year: doc.year ? String(doc.year) : '',
  };
};

// Fila "Cine libre": las 20 películas clásicas más descargadas.
export const searchArchiveFilms = async (): Promise<ArchiveFilm[]> => {
  const data = await fetchJson(searchUrl(BASE_QUERY, 20));
  const docs: any[] = (data && data.response && data.response.docs) || [];
  return docs.map(toFilm).filter((f): f is ArchiveFilm => f !== null);
};

// Normaliza para comparar títulos: sin acentos, sin puntuación,
// en minúsculas. "Él" y "el" comparan igual.
const normalizeTitle = (t: string): string =>
  (t || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const matchCacheKey = (title: string, year?: number): string =>
  normalizeTitle(title) + '|' + (year || '');

const loadMatchCache = async (): Promise<MatchCache> => {
  try {
    const raw = await AsyncStorage.getItem(MATCH_CACHE_KEY);
    if (!raw) {
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as MatchCache)
      : {};
  } catch {
    return {};
  }
};

const saveMatchCache = async (cache: MatchCache): Promise<void> => {
  try {
    await AsyncStorage.setItem(MATCH_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Sin caché, la coincidencia se vuelve a buscar la próxima vez.
  }
};

// ¿Este título de TMDB está en Archive.org? Devuelve el mejor
// candidato (título más parecido; mismo año si se dio). El
// resultado (también "sin coincidencia") se cachea 7 días.
export const findArchiveMatch = async (
  title: string,
  year?: number,
): Promise<ArchiveFilm | null> => {
  const key = matchCacheKey(title, year);
  const cache = await loadMatchCache();
  const cached = cache[key];
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.match;
  }
  let match: ArchiveFilm | null = null;
  try {
    // Palabras del título para la búsqueda por título de
    // Archive.org. Sin palabras (título solo con símbolos), no
    // hay nada que buscar.
    const words = normalizeTitle(title).split(' ').filter(Boolean).slice(0, 6);
    if (words.length > 0) {
      let q = BASE_QUERY + ' AND title:(' + words.join(' ') + ')';
      if (year) {
        q += ' AND year:' + year;
      }
      const data = await fetchJson(searchUrl(q, 10));
      const docs: any[] = (data && data.response && data.response.docs) || [];
      const films = docs.map(toFilm).filter((f): f is ArchiveFilm => f !== null);
      const want = normalizeTitle(title);
      let bestScore = 0;
      for (const film of films) {
        const got = normalizeTitle(film.title);
        let score = 0;
        if (got === want) {
          score = 3;
        } else if (got.startsWith(want) || want.startsWith(got)) {
          score = 2;
        } else if (got.includes(want) || want.includes(got)) {
          score = 1;
        }
        if (score === 0) {
          continue;
        }
        if (year && film.year === String(year)) {
          score += 1;
        }
        if (score > bestScore) {
          bestScore = score;
          match = film;
        }
      }
    }
  } catch {
    // Sin red o Archive.org caído: sin coincidencia por ahora, y
    // NO se cachea el fallo (se reintentará la próxima vez).
    return null;
  }
  cache[key] = { match, at: Date.now() };
  await saveMatchCache(cache);
  return match;
};

// URL directa del mp4 de una película de Archive.org, o null si no
// tiene mp4. Prefiere el `*_512kb.mp4` (el más ligero) y si no hay,
// el mp4 más pequeño. La lista de archivos sale del metadata API.
export const getArchiveMp4 = async (identifier: string): Promise<string | null> => {
  if (!identifier) {
    return null;
  }
  const data = await fetchJson(METADATA_BASE + encodeURIComponent(identifier));
  const files: any[] = (data && data.files) || [];
  const mp4s = files.filter(
    (f) => f && typeof f.name === 'string' && f.format === 'MPEG4',
  );
  if (mp4s.length === 0) {
    return null;
  }
  const preferred =
    mp4s.find((f) => f.name.endsWith('_512kb.mp4')) ||
    mp4s.reduce((smallest: any, f: any) => {
      const size = typeof f.size === 'number' ? f.size : Number(f.size) || 0;
      const smallestSize =
        typeof smallest.size === 'number' ? smallest.size : Number(smallest.size) || 0;
      return size > 0 && (smallestSize === 0 || size < smallestSize) ? f : smallest;
    }, mp4s[0]);
  return (
    DOWNLOAD_BASE + encodeURIComponent(identifier) + '/' + encodeURIComponent(preferred.name)
  );
};
