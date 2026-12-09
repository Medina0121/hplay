// Historial de reproducción: AsyncStorage en vez de localStorage.
// Cada entrada: título, tipo, póster, temporada/episodio, minuto y
// fecha. Port de ver-pelicula/src/services/history.js.

import type { HistoryEntry } from '../types';
import { HISTORY_STORE_KEY, loadJson, removeStored, saveJson } from './storage';

export const loadHistory = async (storeKey: string = HISTORY_STORE_KEY): Promise<HistoryEntry[]> => {
  const list = await loadJson<HistoryEntry[]>(storeKey, []);
  return Array.isArray(list) ? list : [];
};

const saveHistoryList = async (list: HistoryEntry[], storeKey: string): Promise<void> => {
  await saveJson(storeKey, list);
};

// Guarda o actualiza un título al reproducir y al cerrar el video.
// La lista más reciente queda primero; como máximo 100 entradas.
export const recordHistory = async (
  entry: HistoryEntry,
  storeKey: string = HISTORY_STORE_KEY,
): Promise<HistoryEntry[]> => {
  const list = await loadHistory(storeKey);
  const sameEntry = (h: HistoryEntry): boolean =>
    h.id === entry.id &&
    h.type === entry.type &&
    (h.season || 1) === (entry.season || 1) &&
    (h.episode || 1) === (entry.episode || 1);
  const idx = list.findIndex(sameEntry);
  const now = new Date().toISOString();
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...entry, lastWatched: now };
  } else {
    list.unshift({ ...entry, lastWatched: now });
  }
  const trimmed = list.slice(0, 100);
  await saveHistoryList(trimmed, storeKey);
  return trimmed;
};

export const clearHistory = async (
  storeKey: string = HISTORY_STORE_KEY,
): Promise<HistoryEntry[]> => {
  await removeStored(storeKey);
  return [];
};

// Minutos:segundos para mostrar el progreso (por ejemplo 42:07).
export const fmtTime = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(s / 60);
  const rest = String(s % 60).padStart(2, '0');
  return m + ':' + rest;
};

export const fmtDate = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
};
