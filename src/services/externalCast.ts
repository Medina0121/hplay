// Enviar a CUALQUIER TV sin instalar H!Play: Chromecast y DLNA.
// SOLO Cine libre: es el único contenido con URL directa de video
// (mp4 de Archive.org, de `getArchiveMp4`). Los 5 servidores embed
// no tienen archivo directo y NO se pueden mandar por esta vía
// (ver spike-enviar-a-tv-segundo-plano.md §2-3).
//
// Chromecast: react-native-google-cast 4.9.1, receptor por defecto
// de Google (CC1AD845, ya configurado por el plugin en app.json).
// El celular manda la URL y la TV descarga el mp4 sola; el celular
// queda de control remoto (play/pausa, desconectar).
//
// DLNA: expo-ssdp 0.0.4 descubre renderers (M-SEARCH) y el control
// es SOAP a mano con fetch(): SetAVTransportURI / Play / Pause /
// Seek / GetPositionInfo (progreso por polling, cada 5 s).
//
// Límites honestos (del spike):
// - El mp4 debe ser H.264/AAC: si la TV lo rechaza, se muestra un
//   error claro y el video sigue en el celular, nunca silencio.
// - DLNA no tiene subtítulos para mp4 remoto; HLS casi nunca funciona.
// - Fiabilidad por marca: Samsung/LG/Sony/Philips sí; Roku, Fire TV
//   y Apple TV no. Chromecast no cubre Samsung/LG (ahí entra DLNA).
// - Todo exige mismo WiFi; Chromecast además Google Play services.
//
// Nada de esto toca DetailScreen ni PlayerScreen: Cast/DLNA solo
// existen en ArchivePlayerScreen.

import { Platform } from 'react-native';
import GoogleCast, {
  MediaPlayerIdleReason,
  MediaPlayerState,
  MediaStreamType,
  PlayServicesState,
} from 'react-native-google-cast';
import {
  isAvailable as ssdpAvailable,
  search as ssdpSearch,
  SearchTargets,
  SsdpUnavailableError,
} from 'expo-ssdp';
import type { SsdpDevice } from 'expo-ssdp';

export interface ExternalCastMedia {
  url: string;
  title: string;
  posterUrl?: string;
}

export type ExternalCastKind = 'chromecast' | 'dlna';

export type ExternalCastPhase =
  | 'idle'
  | 'discovering'
  | 'connecting'
  | 'playing'
  | 'paused'
  | 'error';

export interface DlnaRenderer {
  usn: string;
  address: string;
  location: string;
  name: string;
  manufacturer: string;
  modelName: string;
  controlUrl: string;
  serviceType: string;
}

export interface ExternalCastState {
  kind: ExternalCastKind | null;
  phase: ExternalCastPhase;
  deviceName: string | null;
  /** Segundos, -1 = desconocida. */
  position: number;
  /** Segundos, -1 = desconocida. */
  duration: number;
  error: string | null;
  renderers: DlnaRenderer[];
}

const CAST_CONNECT_TIMEOUT_MS = 30000;
const DLNA_DISCOVER_TIMEOUT_MS = 8000;
const DLNA_DESCRIPTION_TIMEOUT_MS = 8000;
const DLNA_SOAP_TIMEOUT_MS = 15000;
const DLNA_POLL_MS = 5000;
const DLNA_MAX_POLL_FAILURES = 3;

const DLNA_AV_TRANSPORT = 'AVTransport';

const INCOMPATIBLE_MESSAGE =
  'La TV no pudo reproducir este archivo. Puede que el formato no sea compatible ' +
  '(se necesita mp4 H.264). Sigue viéndola en el celular.';

const initialState: ExternalCastState = {
  kind: null,
  phase: 'idle',
  deviceName: null,
  position: -1,
  duration: -1,
  error: null,
  renderers: [],
};

// ---- Estado + suscripción (useSyncExternalStore) ----

type Listener = () => void;

let state: ExternalCastState = initialState;
const listeners = new Set<Listener>();

const setState = (patch: Partial<ExternalCastState>): void => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

const resetState = (): void => {
  stopDlnaPolling();
  setState({
    kind: null,
    phase: 'idle',
    deviceName: null,
    position: -1,
    duration: -1,
    error: null,
    renderers: [],
  });
};

// ---- Utilidades ----

const fetchWithTimeout = async (
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

/** "3661" -> "1:01:01". */
export const formatClock = (seconds: number): string => {
  if (seconds < 0 || !Number.isFinite(seconds)) {
    return '--:--';
  }
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return h > 0 ? `${h}:${mm}:${String(sec).padStart(2, '0')}` : `${mm}:${String(sec).padStart(2, '0')}`;
};

/** Segundos -> "H:MM:SS", formato que pide DLNA Seek. */
const formatDlnaTime = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
};

/** "H:MM:SS" -> segundos; "NOT_IMPLEMENTED" o vacío -> -1. */
const parseDlnaTime = (value: string | null | undefined): number => {
  if (!value) {
    return -1;
  }
  const m = /^(\d+):(\d{2}):(\d{2})/.exec(value.trim());
  if (!m) {
    return -1;
  }
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
};

const escapeXml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// ---- Chromecast ----

let castListenersReady = false;
let castConnectTimer: ReturnType<typeof setTimeout> | null = null;
let pendingMedia: ExternalCastMedia | null = null;
let castStatusSubs: { remove: () => void }[] = [];

const clearCastConnectTimer = (): void => {
  if (castConnectTimer !== null) {
    clearTimeout(castConnectTimer);
    castConnectTimer = null;
  }
};

const clearCastStatusSubs = (): void => {
  castStatusSubs.forEach((s) => s.remove());
  castStatusSubs = [];
};

// Escucha el estado del receptor: play/pausa, fin y error de carga
// (p. ej. mp4 no H.264: el receptor queda IDLE con idleReason error).
const attachCastClient = (session: {
  getClient: () => import('react-native-google-cast').RemoteMediaClient;
}): void => {
  const client = session.getClient();
  clearCastStatusSubs();
  castStatusSubs.push(
    client.onMediaStatusUpdated((status) => {
      if (!status || state.kind !== 'chromecast') {
        return;
      }
      const position = status.streamPosition;
      const duration =
        typeof status.mediaInfo?.streamDuration === 'number'
          ? status.mediaInfo.streamDuration
          : -1;
      if (status.playerState === MediaPlayerState.PLAYING) {
        setState({ phase: 'playing', position, duration });
      } else if (status.playerState === MediaPlayerState.PAUSED) {
        setState({ phase: 'paused', position, duration });
      } else if (
        status.playerState === MediaPlayerState.IDLE &&
        status.idleReason === MediaPlayerIdleReason.ERROR
      ) {
        setState({ phase: 'error', error: INCOMPATIBLE_MESSAGE });
      }
    }),
  );
  castStatusSubs.push(
    client.onMediaPlaybackEnded(() => {
      if (state.kind === 'chromecast') {
        resetState();
      }
    }),
  );
};

const loadMediaOnCast = async (media: ExternalCastMedia): Promise<void> => {
  const session = await GoogleCast.getSessionManager().getCurrentCastSession();
  if (!session) {
    throw new Error('Sin sesión de Chromecast.');
  }
  attachCastClient(session);
  const device = await session.getCastDevice().catch(() => null);
  setState({
    kind: 'chromecast',
    phase: 'connecting',
    deviceName: device?.friendlyName ?? 'Chromecast',
    error: null,
  });
  await session.getClient().loadMedia({
    autoplay: true,
    mediaInfo: {
      contentUrl: media.url,
      contentType: 'video/mp4',
      streamType: MediaStreamType.BUFFERED,
      metadata: {
        type: 'movie',
        title: media.title,
        subtitle: 'Cine libre · H!Play',
        images: media.posterUrl ? [{ url: media.posterUrl }] : undefined,
      },
    },
  });
  setState({ phase: 'playing' });
};

const ensureCastListeners = (): void => {
  if (castListenersReady) {
    return;
  }
  castListenersReady = true;
  const manager = GoogleCast.getSessionManager();
  manager.onSessionStarted((session) => {
    clearCastConnectTimer();
    attachCastClient(session);
    const media = pendingMedia;
    if (!media) {
      // Sesión retomada sin medio pendiente (p. ej. al reabrir la
      // app): se refleja el estado, sin mandar nada nuevo.
      session
        .getCastDevice()
        .then((d) =>
          setState({
            kind: 'chromecast',
            phase: 'playing',
            deviceName: d?.friendlyName ?? 'Chromecast',
          }),
        )
        .catch(() => undefined);
      return;
    }
    loadMediaOnCast(media).catch(() => {
      setState({ phase: 'error', error: INCOMPATIBLE_MESSAGE });
    });
  });
  manager.onSessionEnded(() => {
    clearCastConnectTimer();
    clearCastStatusSubs();
    pendingMedia = null;
    if (state.kind === 'chromecast') {
      resetState();
    }
  });
  manager.onSessionStartFailed(() => {
    clearCastConnectTimer();
    setState({
      phase: 'error',
      error:
        'No se pudo conectar con el Chromecast. Revisa que la TV y el celular ' +
        'estén en el mismo WiFi e inténtalo de nuevo.',
    });
  });
};

// ---- DLNA: XML a mano (sin dependencias nuevas) ----

// Quita prefijos de namespace: <av:service> -> <service>. El XML
// de descripción de las teles es simple y esto basta.
const stripNamespaces = (xml: string): string =>
  xml.replace(/<(\/?)(?:[A-Za-z_][\w.-]*):/g, '<$1');

const tagText = (xml: string, tag: string): string | null => {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`).exec(xml);
  return match ? match[1].trim() : null;
};

// Resuelve una URL relativa contra la URL de descripción, sin
// depender del global URL (no tipado en este proyecto).
const resolveUrl = (maybeRelative: string, base: string): string => {
  if (/^https?:\/\//i.test(maybeRelative)) {
    return maybeRelative;
  }
  const m = /^(https?:\/\/[^/]+)(\/.*)?$/i.exec(base);
  if (!m) {
    return maybeRelative;
  }
  const origin = m[1];
  if (maybeRelative.startsWith('/')) {
    return origin + maybeRelative;
  }
  const basePath = (m[2] || '/').split('/').slice(0, -1).join('/');
  return origin + basePath + '/' + maybeRelative;
};

const parseDescription = (
  xml: string,
  location: string,
): Omit<DlnaRenderer, 'usn' | 'address' | 'location'> | null => {
  const clean = stripNamespaces(xml);
  const services = [...clean.matchAll(/<service>([\s\S]*?)<\/service>/g)].map((m) => m[1]);
  const av = services.find((s) => (tagText(s, 'serviceType') || '').includes(DLNA_AV_TRANSPORT));
  if (!av) {
    return null;
  }
  const controlUrl = tagText(av, 'controlURL');
  const serviceType = tagText(av, 'serviceType');
  if (!controlUrl || !serviceType) {
    return null;
  }
  return {
    name: tagText(clean, 'friendlyName') || 'TV DLNA',
    manufacturer: tagText(clean, 'manufacturer') || '',
    modelName: tagText(clean, 'modelName') || '',
    controlUrl: resolveUrl(controlUrl, location),
    serviceType,
  };
};

const parseSoapFault = (xml: string): { code: number; description: string } | null => {
  const clean = stripNamespaces(xml);
  const code = tagText(clean, 'errorCode');
  if (!code) {
    return null;
  }
  return {
    code: Number(code) || 0,
    description: tagText(clean, 'errorDescription') || tagText(clean, 'faultstring') || '',
  };
};

// Códigos UPnP habituales, en español y sin jerga.
const friendlyDlnaFault = (xml: string): string => {
  const fault = parseSoapFault(xml);
  if (!fault) {
    return 'La TV rechazó el comando DLNA.';
  }
  switch (fault.code) {
    case 701:
      return 'La TV no puede cambiar de estado ahora mismo. Inténtalo de nuevo.';
    case 702:
      return 'La TV no acepta este comando en su estado actual.';
    case 711:
      return 'La TV rechazó el salto a ese minuto.';
    case 714:
      return 'La TV no acepta este formato de video: necesita mp4 H.264. Sigue viéndola en el celular.';
    case 716:
      return 'La TV no encontró el video en esa dirección.';
    case 402:
      return 'La TV rechazó el comando DLNA (parámetro no válido).';
    default:
      return (
        `La TV respondió con un error DLNA (${fault.code}). ` + fault.description
      ).trim();
  }
};

// Un POST SOAP al servicio AVTransport de la TV. Devuelve el XML
// de respuesta; lanza Error con mensaje en español si la TV
// responde con fault o no responde.
const soapAction = async (
  renderer: DlnaRenderer,
  action: string,
  bodyInner: string,
  timeoutMs: number = DLNA_SOAP_TIMEOUT_MS,
): Promise<string> => {
  const envelope =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" ' +
    's:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">' +
    `<s:Body><u:${action} xmlns:u="${renderer.serviceType}">${bodyInner}</u:${action}></s:Body></s:Envelope>`;
  let res: Response;
  try {
    res = await fetchWithTimeout(
      renderer.controlUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'text/xml; charset="utf-8"',
          SOAPAction: `"${renderer.serviceType}#${action}"`,
        },
        body: envelope,
      },
      timeoutMs,
    );
  } catch {
    throw new Error(
      'No se pudo hablar con la TV por DLNA. Revisa que siga en el mismo WiFi.',
    );
  }
  const text = await res.text().catch(() => '');
  // Algunas teles devuelven el fault con HTTP 200, otras con 500:
  // se revisa el cuerpo en ambos casos.
  const fault = parseSoapFault(text);
  if (fault) {
    throw new Error(friendlyDlnaFault(text));
  }
  if (!res.ok) {
    throw new Error('La TV rechazó el comando DLNA (HTTP ' + res.status + ').');
  }
  return text;
};

// Metadatos DIDL-Lite del video (título + URL). Van escapados
// dentro del SOAP. Algunas teles los rechazan: el arranque lo
// reintenta sin metadatos.
const didlFor = (media: ExternalCastMedia): string =>
  '<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" ' +
  'xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
  'xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/">' +
  '<item id="0" parentID="0" restricted="1">' +
  `<dc:title>${escapeXml(media.title)}</dc:title>` +
  '<upnp:class>object.item.videoItem.movie</upnp:class>' +
  `<res protocolInfo="http-get:*:video/mp4:*">${escapeXml(media.url)}</res>` +
  '</item></DIDL-Lite>';

const setAvTransportUri = (
  renderer: DlnaRenderer,
  media: ExternalCastMedia,
  withMetadata: boolean,
): Promise<string> =>
  soapAction(
    renderer,
    'SetAVTransportURI',
    '<InstanceID>0</InstanceID>' +
      `<CurrentURI>${escapeXml(media.url)}</CurrentURI>` +
      `<CurrentURIMetaData>${withMetadata ? escapeXml(didlFor(media)) : ''}</CurrentURIMetaData>`,
  );

let dlnaRenderer: DlnaRenderer | null = null;
let dlnaPollTimer: ReturnType<typeof setInterval> | null = null;
let dlnaPollFailures = 0;

const stopDlnaPolling = (): void => {
  if (dlnaPollTimer !== null) {
    clearInterval(dlnaPollTimer);
    dlnaPollTimer = null;
  }
  dlnaPollFailures = 0;
};

const pollDlnaPosition = async (): Promise<void> => {
  if (!dlnaRenderer) {
    return;
  }
  try {
    const text = await soapAction(
      dlnaRenderer,
      'GetPositionInfo',
      '<InstanceID>0</InstanceID>',
      8000,
    );
    const clean = stripNamespaces(text);
    dlnaPollFailures = 0;
    setState({
      position: parseDlnaTime(tagText(clean, 'RelTime')),
      duration: parseDlnaTime(tagText(clean, 'TrackDuration')),
    });
  } catch {
    // Sin progreso no se para la película: solo se deja de
    // preguntar tras 3 fallos seguidos.
    dlnaPollFailures += 1;
    if (dlnaPollFailures >= DLNA_MAX_POLL_FAILURES) {
      stopDlnaPolling();
    }
  }
};

const startDlnaPolling = (): void => {
  if (dlnaPollTimer !== null) {
    return;
  }
  dlnaPollTimer = setInterval(() => {
    void pollDlnaPosition();
  }, DLNA_POLL_MS);
};

// ---- API pública ----

const subscribe = (listener: Listener): (() => void) => {
  ensureCastListeners();
  listeners.add(listener);
  if (dlnaRenderer && state.phase === 'playing') {
    startDlnaPolling();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopDlnaPolling();
    }
  };
};

const getState = (): ExternalCastState => state;

const startCast = async (media: ExternalCastMedia): Promise<void> => {
  ensureCastListeners();
  pendingMedia = media;
  // Si ya hay sesión, se manda el video directo.
  const existing = await GoogleCast.getSessionManager()
    .getCurrentCastSession()
    .catch(() => null);
  if (existing) {
    try {
      await loadMediaOnCast(media);
    } catch {
      setState({ phase: 'error', error: INCOMPATIBLE_MESSAGE });
    }
    return;
  }
  if (Platform.OS === 'android') {
    const playServices = await GoogleCast.getPlayServicesState().catch(() => null);
    if (playServices !== null && playServices !== PlayServicesState.SUCCESS) {
      setState({
        kind: 'chromecast',
        phase: 'error',
        error:
          'Google Play services no está disponible en este celular. ' +
          'Sin él no se puede mandar video por Chromecast.',
      });
      return;
    }
  }
  setState({ kind: 'chromecast', phase: 'connecting', deviceName: null, error: null });
  const shown = await GoogleCast.showCastDialog().catch(() => false);
  if (!shown) {
    setState({
      phase: 'error',
      error: 'No se pudo abrir el diálogo de Chromecast.',
    });
    return;
  }
  // El diálogo es del sistema: si el usuario lo cierra sin elegir
  // nada, ningún evento avisa. El temporizador evita quedarse en
  // "conectando" para siempre.
  clearCastConnectTimer();
  castConnectTimer = setTimeout(() => {
    if (state.kind === 'chromecast' && state.phase === 'connecting') {
      setState({
        phase: 'error',
        error:
          'No se eligió ningún Chromecast. Revisa que la TV y el celular ' +
          'estén en el mismo WiFi e inténtalo de nuevo.',
      });
    }
  }, CAST_CONNECT_TIMEOUT_MS);
};

const toggleCastPlayback = async (): Promise<void> => {
  const session = await GoogleCast.getSessionManager()
    .getCurrentCastSession()
    .catch(() => null);
  if (!session) {
    return;
  }
  const client = session.getClient();
  const status = await client.getMediaStatus().catch(() => null);
  if (!status) {
    return;
  }
  try {
    if (status.playerState === MediaPlayerState.PLAYING) {
      await client.pause();
    } else {
      await client.play();
    }
    // El estado se actualiza solo con onMediaStatusUpdated.
  } catch {
    // Sin estado nuevo no se finge nada: el botón sigue como estaba.
  }
};

const disconnectCast = async (stopCasting: boolean = true): Promise<void> => {
  clearCastConnectTimer();
  clearCastStatusSubs();
  pendingMedia = null;
  try {
    await GoogleCast.getSessionManager().endCurrentSession(stopCasting);
  } catch {
    // La sesión ya se había ido.
  }
  if (state.kind === 'chromecast') {
    resetState();
  }
};

const discoverDlna = async (
  timeoutMs: number = DLNA_DISCOVER_TIMEOUT_MS,
): Promise<void> => {
  if (!ssdpAvailable) {
    setState({
      kind: 'dlna',
      phase: 'error',
      error:
        'DLNA no está disponible en este celular (falta el módulo nativo). ' +
        'Prueba con un development build nuevo.',
    });
    return;
  }
  setState({
    kind: 'dlna',
    phase: 'discovering',
    deviceName: null,
    error: null,
    renderers: [],
  });
  let devices: SsdpDevice[];
  try {
    devices = await ssdpSearch({
      searchTargets: [SearchTargets.MEDIA_RENDERER],
      timeoutMs,
    });
  } catch (e) {
    if (e instanceof SsdpUnavailableError) {
      setState({
        phase: 'error',
        error:
          'DLNA no está disponible en este celular (falta el módulo nativo). ' +
          'Prueba con un development build nuevo.',
      });
      return;
    }
    setState({
      phase: 'error',
      error: 'No se pudo buscar teles DLNA. Revisa el WiFi e inténtalo de nuevo.',
    });
    return;
  }
  const seen = new Set<string>();
  const renderers: DlnaRenderer[] = [];
  for (const device of devices) {
    const key = device.location || device.usn || device.address;
    if (!key || seen.has(key) || !device.location) {
      continue;
    }
    seen.add(key);
    try {
      const res = await fetchWithTimeout(device.location, {}, DLNA_DESCRIPTION_TIMEOUT_MS);
      if (!res.ok) {
        continue;
      }
      const parsed = parseDescription(await res.text(), device.location);
      if (!parsed) {
        continue;
      }
      renderers.push({
        usn: device.usn || device.location,
        address: device.address,
        location: device.location,
        ...parsed,
      });
    } catch {
      // Una tele que no responde su descripción no se lista.
      continue;
    }
  }
  if (renderers.length === 0) {
    setState({
      phase: 'error',
      renderers: [],
      error:
        'No se encontró ninguna TV DLNA en esta red WiFi. Revisa que la TV y el ' +
        'celular estén en el mismo WiFi y que DLNA esté activado en la TV ' +
        '(Samsung: AllShare; LG: SmartShare).',
    });
    return;
  }
  setState({ phase: 'idle', renderers });
};

const startDlna = async (
  renderer: DlnaRenderer,
  media: ExternalCastMedia,
): Promise<void> => {
  stopDlnaPolling();
  dlnaRenderer = renderer;
  setState({
    kind: 'dlna',
    phase: 'connecting',
    deviceName: renderer.name,
    position: -1,
    duration: -1,
    error: null,
  });
  try {
    try {
      await setAvTransportUri(renderer, media, true);
    } catch {
      // Algunas teles rechazan los metadatos DIDL: reintento sin ellos.
      await setAvTransportUri(renderer, media, false);
    }
    await soapAction(renderer, 'Play', '<InstanceID>0</InstanceID><Speed>1</Speed>');
    setState({ phase: 'playing' });
    startDlnaPolling();
    void pollDlnaPosition();
  } catch (e) {
    stopDlnaPolling();
    dlnaRenderer = null;
    setState({
      phase: 'error',
      error:
        e instanceof Error
          ? e.message
          : 'No se pudo mandar el video a la TV por DLNA.',
    });
  }
};

const toggleDlnaPlayback = async (): Promise<void> => {
  if (!dlnaRenderer) {
    return;
  }
  const playing = state.phase === 'playing';
  try {
    await soapAction(
      dlnaRenderer,
      playing ? 'Pause' : 'Play',
      '<InstanceID>0</InstanceID>' + (playing ? '' : '<Speed>1</Speed>'),
    );
    setState({ phase: playing ? 'paused' : 'playing' });
  } catch (e) {
    setState({
      phase: 'error',
      error: e instanceof Error ? e.message : 'La TV no respondió al comando.',
    });
  }
};

const seekDlna = async (seconds: number): Promise<void> => {
  if (!dlnaRenderer) {
    return;
  }
  try {
    await soapAction(
      dlnaRenderer,
      'Seek',
      '<InstanceID>0</InstanceID><Unit>REL_TIME</Unit>' +
        `<Target>${formatDlnaTime(seconds)}</Target>`,
    );
    setState({ position: Math.floor(seconds) });
  } catch (e) {
    setState({
      phase: 'error',
      error: e instanceof Error ? e.message : 'La TV rechazó el salto.',
    });
  }
};

const disconnectDlna = async (): Promise<void> => {
  stopDlnaPolling();
  const renderer = dlnaRenderer;
  dlnaRenderer = null;
  if (renderer) {
    try {
      await soapAction(renderer, 'Stop', '<InstanceID>0</InstanceID>', 5000);
    } catch {
      // La TV ya no escucha: no pasa nada.
    }
  }
  if (state.kind === 'dlna') {
    resetState();
  }
};

const disconnectAll = async (): Promise<void> => {
  if (state.kind === 'chromecast') {
    await disconnectCast(true);
  } else if (state.kind === 'dlna') {
    await disconnectDlna();
  }
};

export const externalCast = {
  subscribe,
  getState,
  startCast,
  toggleCastPlayback,
  disconnectCast,
  discoverDlna,
  startDlna,
  toggleDlnaPlayback,
  seekDlna,
  disconnectDlna,
  disconnectAll,
};
