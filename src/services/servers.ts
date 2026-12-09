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
