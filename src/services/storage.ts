// Almacenamiento local de la app nativa.
// La llave de TMDB va en SecureStore (Keystore cifrado en Android);
// si SecureStore falla (algunas TV no lo soportan bien), cae a
// AsyncStorage para que la app no se rompa — menos seguro, pero la
// llave sigue siendo solo del usuario y nunca sale del dispositivo.
// Historial, Mi Lista y ajustes van en AsyncStorage (JSON).
// Las claves web (vp_tmdb_key / vp_history, localStorage del
// navegador) NO se heredan: la llave se vuelve a escribir una vez
// en Ajustes dentro de la app.

import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const KEY_STORE_KEY = 'hplay_tmdb_key';
export const HISTORY_STORE_KEY = 'hplay_history';
export const MY_LIST_STORE_KEY = 'hplay_mylist';
export const SETTINGS_STORE_KEY = 'hplay_settings';
export const UNLOCK_STORE_KEY = 'hplay_unlocked';
// Perfiles por persona (v1.4.0, Fase 1): la lista de perfiles, el
// perfil activo y la marca de migración. Los datos de cada perfil
// viven en claves propias (ver helpers de abajo); las claves
// globales HISTORY/MY_LIST/SETTINGS quedan como respaldo tras la
// migración y ya no se leen ni se escriben en uso normal.
export const PROFILES_STORE_KEY = 'hplay_profiles';
export const ACTIVE_PROFILE_STORE_KEY = 'hplay_active_profile';
export const PROFILES_MIGRATED_KEY = 'hplay_profiles_migrated';
// PIN del modo niños (v1.4.0, Fase 1). Es una puerta para niños,
// no un secreto seguro: va en AsyncStorage en texto plano, igual
// que el resto de los datos locales de la app.
export const KIDS_PIN_STORE_KEY = 'hplay_kids_pin';
// Preferencias de idioma/subtítulos por título (v1.4.0, Fase 1).
export const TITLE_PREFS_STORE_KEY = 'hplay_title_prefs';

// Claves por perfil: historial, Mi Lista y ajustes de cada persona
// viven separados; cambiar de perfil nunca borra datos.
export const historyKeyForProfile = (profileId: string): string =>
  'hplay_history_' + profileId;
export const myListKeyForProfile = (profileId: string): string =>
  'hplay_mylist_' + profileId;
export const settingsKeyForProfile = (profileId: string): string =>
  'hplay_settings_' + profileId;
// Último servidor que funcionó por título (v1.3.0, modo Auto):
// mapa clave `${type}:${id}:T${season}E${episode}` -> id de servicio.
export const LAST_GOOD_STORE_KEY = 'hplay_last_good_server';

export const getStoredKey = async (): Promise<string> => {
  try {
    const v = await SecureStore.getItemAsync(KEY_STORE_KEY);
    if (v) {
      return v;
    }
  } catch {
    // SecureStore no disponible: se intenta el respaldo.
  }
  try {
    return (await AsyncStorage.getItem(KEY_STORE_KEY)) || '';
  } catch {
    return '';
  }
};

export const saveStoredKey = async (key: string): Promise<string> => {
  const clean = (key || '').trim();
  try {
    if (clean) {
      await SecureStore.setItemAsync(KEY_STORE_KEY, clean);
    } else {
      await SecureStore.deleteItemAsync(KEY_STORE_KEY);
    }
    return clean;
  } catch {
    // Respaldo en AsyncStorage si SecureStore falla.
    try {
      if (clean) {
        await AsyncStorage.setItem(KEY_STORE_KEY, clean);
      } else {
        await AsyncStorage.removeItem(KEY_STORE_KEY);
      }
    } catch {
      // Sin almacenamiento: la llave solo vive en esta sesión.
    }
    return clean;
  }
};

export const loadJson = async <T>(name: string, fallback: T): Promise<T> => {
  try {
    const raw = await AsyncStorage.getItem(name);
    if (!raw) {
      return fallback;
    }
    const parsed: unknown = JSON.parse(raw);
    return (parsed as T) ?? fallback;
  } catch {
    return fallback;
  }
};

export const saveJson = async (name: string, value: unknown): Promise<void> => {
  try {
    await AsyncStorage.setItem(name, JSON.stringify(value));
  } catch {
    // Cuota llena o bloqueo: la app sigue sin guardar.
  }
};

export const removeStored = async (name: string): Promise<void> => {
  try {
    await AsyncStorage.removeItem(name);
  } catch {
    // Nada que borrar.
  }
};

// Código de acceso: solo una marca de "ya entró" (el código en sí
// nunca se guarda; se compara con la variable de entorno en cada
// arranque). Va en AsyncStorage, no en SecureStore: no es un secreto.
export const getUnlocked = async (): Promise<boolean> => {
  try {
    return (await AsyncStorage.getItem(UNLOCK_STORE_KEY)) === '1';
  } catch {
    return false;
  }
};

export const setUnlocked = async (value: boolean): Promise<void> => {
  try {
    if (value) {
      await AsyncStorage.setItem(UNLOCK_STORE_KEY, '1');
    } else {
      await AsyncStorage.removeItem(UNLOCK_STORE_KEY);
    }
  } catch {
    // Sin almacenamiento: el código se pedirá de nuevo al arrancar.
  }
};
