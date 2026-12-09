// Respaldo: exportar e importar todos los datos de H!Play
// (v1.4.0, Fase 1).
//
// Exportar: construye un JSON { version: 1, exportedAt, profiles,
// activeProfileId, historyByProfile, myListByProfile,
// settingsByProfile, titlePrefs, lastGoodServers }, lo escribe en
// un archivo temporal con expo-file-system y lo comparte con el
// share sheet del sistema (expo-sharing). Solo se incluyen las
// claves que existen; las que no existen se omiten.
// NOTA: `failedServers` no existe como clave en la app (v1.3.0 no
// guarda los servidores que fallaron, solo el último que funcionó),
// así que no se exporta nada con ese nombre: no se inventa.
//
// Importar: selector de archivos (expo-document-picker, solo
// .json). El JSON se VALIDA entero antes de escribir nada: si la
// forma no es la esperada, no se importa nada y se devuelve el
// error. Tras importar, quien llama debe recargar AppProvider
// (reloadState) para que la app muestre los datos nuevos.

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import type { HistoryEntry, MyListEntry, Profile, Settings } from '../types';
import {
  ACTIVE_PROFILE_STORE_KEY,
  LAST_GOOD_STORE_KEY,
  PROFILES_STORE_KEY,
  TITLE_PREFS_STORE_KEY,
  historyKeyForProfile,
  loadJson,
  myListKeyForProfile,
  saveJson,
  settingsKeyForProfile,
} from './storage';
import { loadProfiles } from './profiles';

export interface BackupData {
  version: 1;
  exportedAt: string;
  profiles?: Profile[];
  activeProfileId?: string;
  historyByProfile?: Record<string, HistoryEntry[]>;
  myListByProfile?: Record<string, MyListEntry[]>;
  settingsByProfile?: Record<string, Settings>;
  titlePrefs?: Record<string, { lang: string; subtitles: boolean }>;
  lastGoodServers?: Record<string, string>;
}

// Lee una clave JSON si existe; si no existe o no es JSON válido,
// devuelve undefined para omitirla del respaldo.
const readIfExists = async <T>(key: string): Promise<T | undefined> => {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) {
      return undefined;
    }
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);

const isValidProfileShape = (p: unknown): p is Profile => {
  if (!isObject(p)) {
    return false;
  }
  return (
    typeof p.id === 'string' &&
    p.id.length > 0 &&
    typeof p.name === 'string' &&
    p.name.length > 0 &&
    typeof p.emoji === 'string' &&
    typeof p.color === 'string' &&
    typeof p.isKid === 'boolean'
  );
};

// Valida la forma mínima del respaldo ANTES de escribir nada.
// Devuelve el error en es-MX, o null si es válido.
export const validateBackup = (data: unknown): string | null => {
  if (!isObject(data)) {
    return 'El archivo no es un respaldo válido de H!Play.';
  }
  if (data.version !== 1) {
    return 'Versión de respaldo no compatible (se esperaba 1).';
  }
  if (data.profiles !== undefined) {
    if (!Array.isArray(data.profiles) || !data.profiles.every(isValidProfileShape)) {
      return 'El respaldo trae perfiles con forma incorrecta.';
    }
  }
  if (data.activeProfileId !== undefined && typeof data.activeProfileId !== 'string') {
    return 'El respaldo trae un perfil activo inválido.';
  }
  const mapOfArrays = (v: unknown): boolean =>
    v === undefined || (isObject(v) && Object.values(v).every((arr) => Array.isArray(arr)));
  if (!mapOfArrays(data.historyByProfile)) {
    return 'El respaldo trae un historial con forma incorrecta.';
  }
  if (!mapOfArrays(data.myListByProfile)) {
    return 'El respaldo trae Mi Lista con forma incorrecta.';
  }
  if (
    data.settingsByProfile !== undefined &&
    !(isObject(data.settingsByProfile) && Object.values(data.settingsByProfile).every(isObject))
  ) {
    return 'El respaldo trae ajustes con forma incorrecta.';
  }
  if (
    data.titlePrefs !== undefined &&
    !(isObject(data.titlePrefs) && Object.values(data.titlePrefs).every(isObject))
  ) {
    return 'El respaldo trae preferencias por título con forma incorrecta.';
  }
  if (
    data.lastGoodServers !== undefined &&
    !(isObject(data.lastGoodServers) &&
      Object.values(data.lastGoodServers).every((v) => typeof v === 'string'))
  ) {
    return 'El respaldo trae servidores guardados con forma incorrecta.';
  }
  return null;
};

export const buildBackup = async (): Promise<BackupData> => {
  const data: BackupData = { version: 1, exportedAt: new Date().toISOString() };
  const profiles = await loadProfiles();
  if (profiles.length > 0) {
    data.profiles = profiles;
  }
  try {
    const activeId = await AsyncStorage.getItem(ACTIVE_PROFILE_STORE_KEY);
    if (activeId) {
      data.activeProfileId = activeId;
    }
  } catch {
    // Sin perfil activo guardado: se omite.
  }
  const historyByProfile: Record<string, HistoryEntry[]> = {};
  const myListByProfile: Record<string, MyListEntry[]> = {};
  const settingsByProfile: Record<string, Settings> = {};
  for (const p of profiles) {
    const h = await readIfExists<HistoryEntry[]>(historyKeyForProfile(p.id));
    if (h !== undefined) {
      historyByProfile[p.id] = h;
    }
    const m = await readIfExists<MyListEntry[]>(myListKeyForProfile(p.id));
    if (m !== undefined) {
      myListByProfile[p.id] = m;
    }
    const s = await readIfExists<Settings>(settingsKeyForProfile(p.id));
    if (s !== undefined) {
      settingsByProfile[p.id] = s;
    }
  }
  if (Object.keys(historyByProfile).length > 0) {
    data.historyByProfile = historyByProfile;
  }
  if (Object.keys(myListByProfile).length > 0) {
    data.myListByProfile = myListByProfile;
  }
  if (Object.keys(settingsByProfile).length > 0) {
    data.settingsByProfile = settingsByProfile;
  }
  const titlePrefs = await readIfExists<Record<string, { lang: string; subtitles: boolean }>>(
    TITLE_PREFS_STORE_KEY,
  );
  if (titlePrefs !== undefined) {
    data.titlePrefs = titlePrefs;
  }
  const lastGood = await readIfExists<Record<string, string>>(LAST_GOOD_STORE_KEY);
  if (lastGood !== undefined) {
    data.lastGoodServers = lastGood;
  }
  return data;
};

// Escribe el respaldo en un archivo temporal y abre el share
// sheet del sistema. Devuelve el nombre del archivo compartido.
export const exportBackup = async (): Promise<string> => {
  const data = await buildBackup();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
  const fileName = 'hplay-backup-' + stamp + '.json';
  const dir = FileSystem.cacheDirectory;
  if (!dir) {
    throw new Error('No hay carpeta temporal para escribir el respaldo.');
  }
  const uri = dir + fileName;
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(data, null, 2));
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Compartir no está disponible en este dispositivo.');
  }
  await Sharing.shareAsync(uri, { mimeType: 'application/json' });
  return fileName;
};

// Abre el selector de archivos, lee el JSON elegido, lo valida y,
// solo si es válido, reemplaza los datos guardados. Devuelve un
// resumen para mostrar en Ajustes.
export const importBackup = async (): Promise<{ profiles: number; importedAt: string }> => {
  const result = await DocumentPicker.getDocumentAsync({
    type: 'application/json',
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets || result.assets.length === 0) {
    throw new Error('Importación cancelada.');
  }
  const uri = result.assets[0].uri;
  const raw = await FileSystem.readAsStringAsync(uri);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('El archivo no es un JSON válido.');
  }
  const error = validateBackup(parsed);
  if (error) {
    throw new Error(error);
  }
  const data = parsed as BackupData;
  // Validado: ahora sí se escribe. Cada campo presente reemplaza
  // lo guardado; los ausentes se dejan como están.
  if (data.profiles !== undefined) {
    await saveJson(PROFILES_STORE_KEY, data.profiles);
  }
  if (data.activeProfileId !== undefined) {
    try {
      await AsyncStorage.setItem(ACTIVE_PROFILE_STORE_KEY, data.activeProfileId);
    } catch {
      // Sin almacenamiento: el perfil activo no se guarda.
    }
  }
  if (data.historyByProfile) {
    for (const [id, list] of Object.entries(data.historyByProfile)) {
      await saveJson(historyKeyForProfile(id), list);
    }
  }
  if (data.myListByProfile) {
    for (const [id, list] of Object.entries(data.myListByProfile)) {
      await saveJson(myListKeyForProfile(id), list);
    }
  }
  if (data.settingsByProfile) {
    for (const [id, s] of Object.entries(data.settingsByProfile)) {
      await saveJson(settingsKeyForProfile(id), s);
    }
  }
  if (data.titlePrefs !== undefined) {
    await saveJson(TITLE_PREFS_STORE_KEY, data.titlePrefs);
  }
  if (data.lastGoodServers !== undefined) {
    await saveJson(LAST_GOOD_STORE_KEY, data.lastGoodServers);
  }
  // loadJson se usa aquí para que el importador no dependa de
  // cachés en memoria: re-lee lo que acaba de escribir.
  const check = await loadJson<Profile[]>(PROFILES_STORE_KEY, []);
  return { profiles: Array.isArray(check) ? check.length : 0, importedAt: data.exportedAt || '' };
};
