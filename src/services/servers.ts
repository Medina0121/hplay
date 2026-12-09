// Memoria del último servidor que funcionó por título (v1.3.0).
//
// El modo Auto del reproductor empieza por el servidor que la
// última vez sí arrancó el video de ese título; si no hay memoria,
// empieza por el servicio inicial. Guardado en AsyncStorage como
// un mapa clave -> id de servicio. La clave incluye tipo, id de
// TMDB, temporada y episodio: una serie no comparte memoria entre
// capítulos.
//
// HONESTO: esto solo recuerda lo que funcionó, no mide velocidad
// ni calidad. Ningún servicio publica una API para medir antes de
// reproducir cuál va más rápido, así que "el mejor" aquí significa
// "el último que arrancó para este título", nada más.

import type { TitleItem } from '../types';
import { LAST_GOOD_STORE_KEY, loadJson, saveJson } from './storage';
import { SERVICES, serviceById } from './players';

export type LastGoodMap = Record<string, string>;

export const titleServerKey = (item: TitleItem, season: number, episode: number): string =>
  item.type + ':' + item.id + ':T' + (season || 1) + 'E' + (episode || 1);

export const loadLastGoodMap = async (): Promise<LastGoodMap> =>
  loadJson<LastGoodMap>(LAST_GOOD_STORE_KEY, {});

export const getLastGoodServer = (map: LastGoodMap, key: string): string | null => {
  const id = map[key];
  // Solo valen ids de servicio conocidos; un mapa viejo o corrupto
  // no debe dejar el reproductor sin servicio.
  return id && SERVICES.some((s) => s.id === id) ? id : null;
};

export const saveLastGoodServer = async (
  map: LastGoodMap,
  key: string,
  serviceId: string,
): Promise<LastGoodMap> => {
  const next: LastGoodMap = { ...map, [key]: serviceById(serviceId).id };
  await saveJson(LAST_GOOD_STORE_KEY, next);
  return next;
};

// ---- Servidores marcados como "No funciona" (v1.4.0, Fase 3) ----
//
// El botón "No funciona" del reproductor marca el servicio actual
// como fallido para ese título, 7 días. El modo Auto debe SALTAR
// esos servidores al elegir el siguiente, y nunca registrar uno
// marcado como último bueno. Mapa en AsyncStorage (clave
// `hplay_failed_servers`):
//   `${type}:${id}:T${season}E${episode}` -> { servicio: ms de caducidad }
// Los marcados caducados se limpian al leer.

export const FAILED_SERVERS_STORE_KEY = 'hplay_failed_servers';

const FAILED_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type FailedServerMap = Record<string, Record<string, number>>;

export const loadFailedServerMap = async (): Promise<FailedServerMap> => {
  const raw = await loadJson<FailedServerMap>(FAILED_SERVERS_STORE_KEY, {});
  const now = Date.now();
  let changed = false;
  const pruned: FailedServerMap = {};
  for (const key of Object.keys(raw || {})) {
    const entry = raw[key];
    if (!entry || typeof entry !== 'object') {
      changed = true;
      continue;
    }
    const kept: Record<string, number> = {};
    for (const serviceId of Object.keys(entry)) {
      if (typeof entry[serviceId] === 'number' && entry[serviceId] > now) {
        kept[serviceId] = entry[serviceId];
      } else {
        changed = true;
      }
    }
    if (Object.keys(kept).length > 0) {
      pruned[key] = kept;
    } else if (Object.keys(entry).length > 0) {
      changed = true;
    }
  }
  if (changed) {
    await saveJson(FAILED_SERVERS_STORE_KEY, pruned);
  }
  return pruned;
};

// Servicios marcados como fallidos para este título (sin caducar).
export const getFailedServersForTitle = (map: FailedServerMap, key: string): Set<string> => {
  const entry = map[key];
  if (!entry) {
    return new Set();
  }
  const now = Date.now();
  return new Set(
    Object.keys(entry).filter(
      (serviceId) =>
        typeof entry[serviceId] === 'number' &&
        entry[serviceId] > now &&
        SERVICES.some((s) => s.id === serviceId),
    ),
  );
};

export const isServerFailed = (map: FailedServerMap, key: string, serviceId: string): boolean =>
  getFailedServersForTitle(map, key).has(serviceId);

export const markServerFailed = async (
  map: FailedServerMap,
  key: string,
  serviceId: string,
): Promise<FailedServerMap> => {
  const next: FailedServerMap = {
    ...map,
    [key]: { ...(map[key] || {}), [serviceById(serviceId).id]: Date.now() + FAILED_TTL_MS },
  };
  await saveJson(FAILED_SERVERS_STORE_KEY, next);
  return next;
};
