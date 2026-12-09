// Perfiles por persona (v1.4.0, Fase 1).
//
// Cada persona tiene su propio historial, Mi Lista y ajustes, en
// claves `hplay_history_<id>`, `hplay_mylist_<id>` y
// `hplay_settings_<id>`. Cambiar de perfil solo cambia qué claves
// se leen/escriben: NUNCA borra datos de ningún perfil.
//
// Migración (una sola vez): si no existen perfiles, se crea el
// perfil "Principal" y se COPIAN los datos de las claves globales
// actuales (historial, Mi Lista, ajustes) a las claves de ese
// perfil. Las claves globales NO se borran: quedan como respaldo.
// La migración se marca con `hplay_profiles_migrated`.
//
// PIN del modo niños: también vive aquí (clave `hplay_kids_pin`).
// HONESTO: es una puerta para niños, no un secreto seguro. El PIN
// se guarda en AsyncStorage en texto plano, sin cifrar; cualquiera
// con acceso al dispositivo puede leerlo. Solo evita que un niño
// cambie de perfil o salga del modo niños por accidente, no que
// un adulto lo haga a propósito.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Profile, Settings } from '../types';
import { colors } from '../theme';
import {
  ACTIVE_PROFILE_STORE_KEY,
  HISTORY_STORE_KEY,
  KIDS_PIN_STORE_KEY,
  MY_LIST_STORE_KEY,
  PROFILES_MIGRATED_KEY,
  PROFILES_STORE_KEY,
  SETTINGS_STORE_KEY,
  historyKeyForProfile,
  loadJson,
  myListKeyForProfile,
  saveJson,
  settingsKeyForProfile,
} from './storage';

export const PROFILE_EMOJIS = ['🍓', '🍇', '🍊', '🍌', '🥝', '🍒', '🦁', '🐼', '🦊', '🚀', '⭐', '🎬'];

export const PROFILE_COLORS = [
  colors.red,
  colors.orange,
  colors.pink,
  colors.cyan,
  '#22c55e',
  '#a855f7',
  '#eab308',
  '#3b82f6',
];

const DEFAULT_PROFILE_ID = 'principal';

const isValidProfile = (p: unknown): p is Profile => {
  if (!p || typeof p !== 'object') {
    return false;
  }
  const o = p as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    o.id.length > 0 &&
    typeof o.name === 'string' &&
    o.name.length > 0 &&
    typeof o.emoji === 'string' &&
    typeof o.color === 'string' &&
    typeof o.isKid === 'boolean'
  );
};

export const loadProfiles = async (): Promise<Profile[]> => {
  const list = await loadJson<Profile[]>(PROFILES_STORE_KEY, []);
  return Array.isArray(list) ? list.filter(isValidProfile) : [];
};

export const loadActiveProfileId = async (): Promise<string | null> => {
  try {
    return await AsyncStorage.getItem(ACTIVE_PROFILE_STORE_KEY);
  } catch {
    return null;
  }
};

const saveProfiles = async (profiles: Profile[]): Promise<void> => {
  await saveJson(PROFILES_STORE_KEY, profiles);
};

const saveActiveProfileId = async (id: string): Promise<void> => {
  try {
    await AsyncStorage.setItem(ACTIVE_PROFILE_STORE_KEY, id);
  } catch {
    // Sin almacenamiento: el perfil activo solo vive en sesión.
  }
};

const isMigrated = async (): Promise<boolean> => {
  try {
    return (await AsyncStorage.getItem(PROFILES_MIGRATED_KEY)) === '1';
  } catch {
    return false;
  }
};

const markMigrated = async (): Promise<void> => {
  try {
    await AsyncStorage.setItem(PROFILES_MIGRATED_KEY, '1');
  } catch {
    // Nada que hacer: la migración se reintentará al arrancar.
  }
};

// Crea el perfil "Principal" y migra los datos globales actuales
// a sus claves. Si ya hay perfiles, no toca nada.
export const ensureProfiles = async (): Promise<{ profiles: Profile[]; activeId: string }> => {
  const existing = await loadProfiles();
  if (existing.length > 0) {
    const storedActive = await loadActiveProfileId();
    const activeId =
      storedActive && existing.some((p) => p.id === storedActive)
        ? storedActive
        : existing[0].id;
    return { profiles: existing, activeId };
  }
  const principal: Profile = {
    id: DEFAULT_PROFILE_ID,
    name: 'Principal',
    emoji: '🍓',
    color: colors.red,
    isKid: false,
  };
  // Migración: copiar (no mover) los datos globales a Principal.
  // Las claves globales quedan intactas como respaldo.
  if (!(await isMigrated())) {
    try {
      const [history, myList, settings] = await Promise.all([
        loadJson<unknown>(HISTORY_STORE_KEY, []),
        loadJson<unknown>(MY_LIST_STORE_KEY, []),
        loadJson<Partial<Settings>>(SETTINGS_STORE_KEY, {}),
      ]);
      await Promise.all([
        saveJson(historyKeyForProfile(principal.id), Array.isArray(history) ? history : []),
        saveJson(myListKeyForProfile(principal.id), Array.isArray(myList) ? myList : []),
        saveJson(settingsKeyForProfile(principal.id), { ...settings }),
      ]);
    } catch {
      // Si la copia falla, el perfil se crea igual con datos
      // vacíos; los globales siguen ahí como respaldo.
    }
    await markMigrated();
  }
  await saveProfiles([principal]);
  await saveActiveProfileId(principal.id);
  return { profiles: [principal], activeId: principal.id };
};

export const createProfile = async (
  input: { name: string; emoji: string; color: string; isKid: boolean },
  current: Profile[],
): Promise<Profile[]> => {
  const profile: Profile = {
    id: 'p_' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36),
    name: input.name.trim() || 'Perfil',
    emoji: input.emoji || '⭐',
    color: input.color || colors.red,
    isKid: input.isKid,
  };
  const next = [...current, profile];
  await saveProfiles(next);
  return next;
};

export const updateProfile = async (
  id: string,
  patch: Partial<Omit<Profile, 'id'>>,
  current: Profile[],
): Promise<Profile[]> => {
  const next = current.map((p) => (p.id === id ? { ...p, ...patch } : p));
  await saveProfiles(next);
  return next;
};

// Borrar un perfil: prohibido borrar el último y prohibido borrar
// el activo sin cambiar antes a otro. Devuelve un mensaje de error
// en es-MX, o null si se borró bien. Los datos del perfil borrado
// (sus claves hplay_history_<id> etc.) se borran con él.
export const deleteProfile = async (
  id: string,
  current: Profile[],
  activeId: string,
): Promise<{ profiles: Profile[]; error: string | null }> => {
  if (current.length <= 1) {
    return { profiles: current, error: 'No se puede borrar el único perfil.' };
  }
  if (id === activeId) {
    return { profiles: current, error: 'Cambia primero a otro perfil para borrar este.' };
  }
  const next = current.filter((p) => p.id !== id);
  await saveProfiles(next);
  try {
    await Promise.all([
      AsyncStorage.removeItem(historyKeyForProfile(id)),
      AsyncStorage.removeItem(myListKeyForProfile(id)),
      AsyncStorage.removeItem(settingsKeyForProfile(id)),
    ]);
  } catch {
    // La lista ya se guardó sin el perfil; sus datos huérfanos no
    // se vuelven a leer.
  }
  return { profiles: next, error: null };
};

export const setActiveProfile = async (id: string): Promise<void> => {
  await saveActiveProfileId(id);
};

// ---- PIN del modo niños ----
// HONESTO: es una puerta para niños, no un secreto seguro (ver el
// encabezado del archivo). Solo 4 dígitos, en texto plano.
export const getKidsPin = async (): Promise<string> => {
  try {
    return (await AsyncStorage.getItem(KIDS_PIN_STORE_KEY)) || '';
  } catch {
    return '';
  }
};

export const setKidsPin = async (pin: string): Promise<void> => {
  const clean = (pin || '').replace(/[^0-9]/g, '').slice(0, 4);
  try {
    if (clean.length === 4) {
      await AsyncStorage.setItem(KIDS_PIN_STORE_KEY, clean);
    } else if (clean.length === 0) {
      await AsyncStorage.removeItem(KIDS_PIN_STORE_KEY);
    }
  } catch {
    // Sin almacenamiento: el PIN no se guarda.
  }
};

export const isValidPin = (pin: string): boolean => /^[0-9]{4}$/.test(pin || '');
