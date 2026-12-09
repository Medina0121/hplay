// Calidad y subtítulos por título (v1.4.0, Fase 1).
//
// Mapa en AsyncStorage (clave `hplay_title_prefs`):
//   `${type}:${id}` -> { lang: 'LAT' | 'ESP' | 'SUB', subtitles: boolean }
//
// HONESTO: solo se guarda lo que el usuario elige (idioma y si
// prefiere subtítulos). NO se inventan parámetros de los servicios:
// ningún reproductor documenta cómo forzar subtítulos por URL, así
// que esto es memoria de preferencia, no un parámetro que se le
// pase al embed. La fase 3 usará `applyTitlePref` desde PlayerView
// para guardar los cambios que el usuario haga dentro del
// reproductor.

import type { TitleType } from '../types';
import { TITLE_PREFS_STORE_KEY, loadJson, saveJson } from './storage';

export interface TitlePref {
  lang: string;
  subtitles: boolean;
}

export type TitlePrefMap = Record<string, TitlePref>;

export const titlePrefKey = (type: TitleType | string, id: number): string =>
  type + ':' + id;

const loadTitlePrefs = async (): Promise<TitlePrefMap> => {
  const map = await loadJson<TitlePrefMap>(TITLE_PREFS_STORE_KEY, {});
  return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
};

export const getTitlePref = async (
  type: TitleType | string,
  id: number,
): Promise<TitlePref | null> => {
  const map = await loadTitlePrefs();
  const pref = map[titlePrefKey(type, id)];
  if (!pref || typeof pref.lang !== 'string' || typeof pref.subtitles !== 'boolean') {
    return null;
  }
  return pref;
};

export const saveTitlePref = async (
  type: TitleType | string,
  id: number,
  pref: TitlePref,
): Promise<void> => {
  const map = await loadTitlePrefs();
  map[titlePrefKey(type, id)] = { lang: pref.lang, subtitles: pref.subtitles };
  await saveJson(TITLE_PREFS_STORE_KEY, map);
};

// Punto de entrada para PlayerView (fase 3): cuando el usuario
// cambie el idioma o los subtítulos dentro del reproductor, el
// reproductor llamará a applyTitlePref para recordar la elección
// de ese título. En esta fase solo guarda; no toca el reproductor.
export const applyTitlePref = async (
  type: TitleType | string,
  id: number,
  pref: TitlePref,
): Promise<void> => {
  await saveTitlePref(type, id, pref);
};
