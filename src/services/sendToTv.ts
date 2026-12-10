// Enviar a TV (v1.7.0, Ola 2A): cliente del celular.
// Descubre la TV en el WiFi local (mDNS + broadcast UDP +
// IP manual), se empareja con el código de 6 dígitos que la TV
// muestra en Ajustes y le manda reproducir por HTTP.
// La TV corre el receptor (src/services/tvReceiver.ts).
//
// Protocolo verificado en el harness de Node
// (spike-enviar-a-tv-harness/): mismo JSON, mismos puertos.
// Nada de esto funciona en Expo Go: zeroconf, tcp-socket y udp
// llevan código nativo; hace falta development build.

import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Zeroconf from 'react-native-zeroconf';
import type { Service } from 'react-native-zeroconf';
import UdpSockets from 'react-native-udp';
import type { TitleType } from '../types';

// Puertos fijos del protocolo (mismos que el harness y el
// receptor de la TV). No cambiar sin cambiar los dos lados.
export const TV_DISCOVERY_PORT = 48230;
export const TV_COMMAND_PORT = 48231;
export const TV_SERVICE_TYPE = 'hplay';

export interface DiscoveredTv {
  id: string;
  name: string;
  address: string;
  port: number;
  source: 'mdns' | 'udp' | 'manual';
  paired: boolean;
}

export interface RemotePlayPayload {
  tmdbId: number;
  type: TitleType;
  title: string;
  year: string;
  poster: string | null;
  season: number;
  episode: number;
  service: string;
  lang: string;
  resumePosition: number;
}

export interface TvStatus {
  ok: boolean;
  playing: boolean;
  title: string | null;
  service: string | null;
  position: number;
  duration: number;
}

export type TvErrorKind =
  | 'unreachable'
  | 'not-paired'
  | 'unauthorized'
  | 'bad-request'
  | 'code-incorrecto'
  | 'unknown';

export class TvError extends Error {
  kind: TvErrorKind;

  constructor(kind: TvErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

// ---- TVs emparejadas (token por TV) ----
// El token es lo que autoriza a mandar a esa TV: va en
// SecureStore (Keystore) como un JSON con todas las TVs; si
// SecureStore falla (algunas TV/cajas), cae a AsyncStorage,
// mismo patrón que storage.ts para la llave de TMDB.
const PAIRED_TVS_KEY = 'hplay_paired_tvs';
const DEVICE_NAME_KEY = 'hplay_device_name';

export interface PairedTv {
  id: string;
  name: string;
  address: string;
  port: number;
  token: string;
  pairedAt: string;
}

const loadPairedMap = async (): Promise<Record<string, PairedTv>> => {
  const read = async (): Promise<string | null> => {
    try {
      const v = await SecureStore.getItemAsync(PAIRED_TVS_KEY);
      if (v) {
        return v;
      }
    } catch {
      // SecureStore no disponible: se intenta el respaldo.
    }
    try {
      return await AsyncStorage.getItem(PAIRED_TVS_KEY);
    } catch {
      return null;
    }
  };
  try {
    const raw = await read();
    if (!raw) {
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, PairedTv>;
    }
    return {};
  } catch {
    return {};
  }
};

const savePairedMap = async (map: Record<string, PairedTv>): Promise<void> => {
  const raw = JSON.stringify(map);
  try {
    await SecureStore.setItemAsync(PAIRED_TVS_KEY, raw);
    return;
  } catch {
    // Respaldo en AsyncStorage si SecureStore falla.
  }
  try {
    await AsyncStorage.setItem(PAIRED_TVS_KEY, raw);
  } catch {
    // Sin almacenamiento: el emparejamiento no se guarda.
  }
};

export const getPairedTvs = async (): Promise<PairedTv[]> => {
  const map = await loadPairedMap();
  return Object.values(map);
};

const getPairedToken = async (tvId: string): Promise<string | null> => {
  const map = await loadPairedMap();
  return map[tvId]?.token ?? null;
};

export const forgetTv = async (tvId: string): Promise<void> => {
  const map = await loadPairedMap();
  delete map[tvId];
  await savePairedMap(map);
};

// Nombre de este dispositivo, como lo verá la TV en su lista
// de emparejados. Se genera una vez ("Celular H!Play · AB12")
// para que dos celulares no se confundan en la lista.
export const getDeviceName = async (): Promise<string> => {
  try {
    const stored = await AsyncStorage.getItem(DEVICE_NAME_KEY);
    if (stored) {
      return stored;
    }
  } catch {
    // Sin almacenamiento: se genera uno de sesión.
  }
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const name = 'Celular H!Play · ' + suffix;
  try {
    await AsyncStorage.setItem(DEVICE_NAME_KEY, name);
  } catch {
    // Sin almacenamiento: el nombre solo vive en esta sesión.
  }
  return name;
};

// ---- HTTP con tiempo límite ----
// fetch sin timeout se queda colgado si la TV no responde; en
// red local un comando debe contestar en pocos segundos.
const fetchWithTimeout = async (
  url: string,
  options: RequestInit,
  timeoutMs: number,
): Promise<Response> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

const isNetworkError = (e: unknown): boolean =>
  e instanceof Error && (e.name === 'AbortError' || e.name === 'TypeError');

const tvBase = (tv: { address: string; port: number }): string =>
  'http://' + tv.address + ':' + tv.port;

// ---- Descubrimiento ----
// mDNS y broadcast UDP corren en paralelo durante timeoutMs;
// el que conteste primero gana, el otro solo añade TVs que el
// primero no vio. Si el router bloquea el multicast, mDNS no
// encuentra nada y queda el UDP; si bloquea también el
// broadcast, queda la IP manual (ver probeTv).
export const discoverTvs = async (timeoutMs = 5000): Promise<DiscoveredTv[]> => {
  const found = new Map<string, DiscoveredTv>();
  const paired = await loadPairedMap();
  const add = (tv: Omit<DiscoveredTv, 'paired'>): void => {
    if (!found.has(tv.id)) {
      found.set(tv.id, { ...tv, paired: Boolean(paired[tv.id]) });
    }
  };

  // Opción A: mDNS/Bonjour con react-native-zeroconf.
  // La TV publica `_hplay._tcp` con su nombre y puerto.
  const zc = new Zeroconf();
  const onResolved = (service: Service): void => {
    const ipv4 = service.ipv4?.[0] || service.addresses?.find((a) => a.indexOf(':') === -1);
    if (!ipv4 || !service.port) {
      return;
    }
    add({
      id: ipv4 + ':' + service.port,
      name: service.txt?.name || service.name || 'H!Play TV',
      address: ipv4,
      port: service.port,
      source: 'mdns',
    });
  };
  zc.addListener('resolved', onResolved);
  zc.addListener('error', () => {
    // mDNS falló en esta red: el UDP sigue intentándolo.
  });
  try {
    zc.scan({ type: TV_SERVICE_TYPE, protocol: 'tcp', domain: 'local.' });
  } catch {
    // Sin mDNS en este dispositivo: queda el UDP.
  }

  // Opción B: broadcast UDP propio. El celular manda
  // {"type":"hplay-discover"} y la TV responde con su nombre.
  let udp: ReturnType<typeof UdpSockets.createSocket> | null = null;
  try {
    udp = UdpSockets.createSocket({ type: 'udp4' });
    udp.on('message', (msg: unknown, rinfo: { address: string; port: number }) => {
      try {
        const data: unknown = JSON.parse(String(msg));
        if (
          data &&
          typeof data === 'object' &&
          (data as { type?: unknown }).type === 'hplay-tv'
        ) {
          const d = data as { name?: unknown; commandPort?: unknown };
          const port =
            typeof d.commandPort === 'number' ? d.commandPort : TV_COMMAND_PORT;
          add({
            id: rinfo.address + ':' + port,
            name: typeof d.name === 'string' && d.name ? d.name : 'H!Play TV',
            address: rinfo.address,
            port,
            source: 'udp',
          });
        }
      } catch {
        // Respuesta no JSON: se ignora.
      }
    });
    udp.on('error', () => {
      // UDP no disponible en este dispositivo/red: queda mDNS.
    });
    udp.bind(() => {
      try {
        udp?.setBroadcast(true);
        const probe = JSON.stringify({ type: 'hplay-discover' });
        udp?.send(probe, undefined, undefined, TV_DISCOVERY_PORT, '255.255.255.255');
      } catch {
        // Sin broadcast: queda mDNS.
      }
    });
  } catch {
    // Sin UDP: queda mDNS.
  }

  await new Promise((resolve) => setTimeout(resolve, timeoutMs));
  try {
    zc.stop();
  } catch {
    // Ya parado.
  }
  try {
    zc.removeAllListeners();
  } catch {
    // Sin listeners.
  }
  try {
    udp?.close();
  } catch {
    // Ya cerrado.
  }
  // Las emparejadas antes, aunque no se hayan visto en la red:
  // si la TV está apagada no se podrá mandar, pero la lista no
  // pierde el emparejamiento por un escaneo fallido.
  Object.values(paired).forEach((p) => {
    if (!found.has(p.id)) {
      found.set(p.id, {
        id: p.id,
        name: p.name,
        address: p.address,
        port: p.port,
        source: 'manual',
        paired: true,
      });
    }
  });
  return [...found.values()];
};

// Prueba si una IP es una TV H!Play: cualquier respuesta HTTP
// (incluso el 401 de /status sin token) confirma que ahí hay
// una TV con el receptor. Sirve para la IP manual.
export const probeTv = async (address: string): Promise<boolean> => {
  try {
    await fetchWithTimeout(
      'http://' + address + ':' + TV_COMMAND_PORT + '/status',
      { method: 'GET' },
      2500,
    );
    return true;
  } catch (e: unknown) {
    if (isNetworkError(e)) {
      return false;
    }
    // Cualquier respuesta HTTP (401 incluido) ya es "sí hay TV".
    return true;
  }
};

// ---- Emparejamiento y comandos ----
export const pairTv = async (
  tv: DiscoveredTv,
  code: string,
  deviceName: string,
): Promise<void> => {
  let res: Response;
  try {
    res = await fetchWithTimeout(
      tvBase(tv) + '/pair',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim(), deviceName }),
      },
      5000,
    );
  } catch (e: unknown) {
    if (isNetworkError(e)) {
      throw new TvError(
        'unreachable',
        'La TV no responde. Abre H!Play en la TV y revisa que estén en el mismo WiFi.',
      );
    }
    throw new TvError('unknown', 'No se pudo emparejar con la TV.');
  }
  if (res.status === 401) {
    throw new TvError('code-incorrecto', 'Código incorrecto. Revisa el código en la TV.');
  }
  if (!res.ok) {
    throw new TvError('unknown', 'La TV rechazó el emparejamiento.');
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    throw new TvError('unknown', 'La TV contestó algo raro al emparejar.');
  }
  const token =
    data && typeof data === 'object'
      ? (data as { token?: unknown }).token
      : null;
  if (typeof token !== 'string' || !token) {
    throw new TvError('unknown', 'La TV no devolvió el token de emparejamiento.');
  }
  const map = await loadPairedMap();
  map[tv.id] = {
    id: tv.id,
    name: tv.name,
    address: tv.address,
    port: tv.port,
    token,
    pairedAt: new Date().toISOString(),
  };
  await savePairedMap(map);
};

// Manda reproducir a la TV. Necesita el token guardado: sin
// emparejar, lanza 'not-paired' y la pantalla pide el código.
// Si la TV contesta 401, el token ya no vale: se borra el
// emparejamiento y también se pide el código de nuevo.
export const sendPlayToTv = async (
  tv: DiscoveredTv,
  payload: RemotePlayPayload,
): Promise<void> => {
  const token = await getPairedToken(tv.id);
  if (!token) {
    throw new TvError('not-paired', 'Esta TV no está emparejada. Escribe el código que muestra.');
  }
  let res: Response;
  try {
    res = await fetchWithTimeout(
      tvBase(tv) + '/play',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token,
        },
        body: JSON.stringify(payload),
      },
      5000,
    );
  } catch (e: unknown) {
    if (isNetworkError(e)) {
      throw new TvError(
        'unreachable',
        'La TV no responde. Abre H!Play en la TV y revisa que estén en el mismo WiFi.',
      );
    }
    throw new TvError('unknown', 'No se pudo enviar a la TV.');
  }
  if (res.status === 401) {
    await forgetTv(tv.id);
    throw new TvError(
      'unauthorized',
      'La TV ya no reconoce este celular. Empareja de nuevo con el código.',
    );
  }
  if (res.status === 400) {
    throw new TvError('bad-request', 'La TV no entendió qué reproducir.');
  }
  if (!res.ok) {
    throw new TvError('unknown', 'La TV no pudo reproducir esto.');
  }
};

export const getTvStatus = async (tv: DiscoveredTv): Promise<TvStatus> => {
  const token = await getPairedToken(tv.id);
  if (!token) {
    throw new TvError('not-paired', 'Esta TV no está emparejada.');
  }
  let res: Response;
  try {
    res = await fetchWithTimeout(
      tvBase(tv) + '/status',
      { method: 'GET', headers: { Authorization: 'Bearer ' + token } },
      5000,
    );
  } catch (e: unknown) {
    if (isNetworkError(e)) {
      throw new TvError(
        'unreachable',
        'La TV no responde. Abre H!Play en la TV y revisa que estén en el mismo WiFi.',
      );
    }
    throw new TvError('unknown', 'No se pudo consultar la TV.');
  }
  if (res.status === 401) {
    await forgetTv(tv.id);
    throw new TvError('unauthorized', 'La TV ya no reconoce este celular.');
  }
  if (!res.ok) {
    throw new TvError('unknown', 'La TV no contestó su estado.');
  }
  const data: unknown = await res.json().catch(() => null);
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  return {
    ok: true,
    playing: d.playing === true,
    title: typeof d.title === 'string' ? d.title : null,
    service: typeof d.service === 'string' ? d.service : null,
    position: typeof d.position === 'number' ? d.position : 0,
    duration: typeof d.duration === 'number' ? d.duration : 0,
  };
};
