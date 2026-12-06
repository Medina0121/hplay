// Mi Lista: favoritos en AsyncStorage (solo en este dispositivo,
// igual que el historial). Port de ver-pelicula/src/services/mylist.js.

import type { MyListEntry, TitleItem } from '../types';
import { MY_LIST_STORE_KEY, loadJson, saveJson } from './storage';

export const loadMyList = async (): Promise<MyListEntry[]> => {
  const list = await loadJson<MyListEntry[]>(MY_LIST_STORE_KEY, []);
  return Array.isArray(list) ? list : [];
};

export const isInMyList = (list: MyListEntry[], id: number, type: string): boolean =>
  list.some((entry) => entry.id === id && entry.type === type);

// Agrega o quita un título; devuelve la lista nueva y si quedó
// agregado (true) o quitado (false).
export const toggleMyList = async (
  item: TitleItem,
): Promise<{ list: MyListEntry[]; added: boolean }> => {
  const list = await loadMyList();
  const idx = list.findIndex((entry) => entry.id === item.id && entry.type === item.type);
  if (idx >= 0) {
    list.splice(idx, 1);
    await saveJson(MY_LIST_STORE_KEY, list);
    return { list, added: false };
  }
  list.unshift({
    id: item.id,
    type: item.type,
    title: item.title,
    poster: item.poster || null,
    year: item.year || '',
    addedAt: new Date().toISOString(),
  });
  await saveJson(MY_LIST_STORE_KEY, list);
  return { list, added: true };
};
