// Enviar a TV (v1.7.0, Ola 2A): receptor de la TV.
// La TV corre un mini servidor HTTP en el puerto 48231 (con
// react-native-tcp-socket), publica `_hplay._tcp` por mDNS y
// responde al broadcast UDP de descubrimiento en el 48230.
// El celular manda los comandos con fetch() normal (ver
// src/services/sendToTv.ts).
//
// Alcance v1: solo recibe mientras H!Play está abierto en la
// TV (primer plano). Si la app se cierra, Android puede matar
// el proceso y el receptor muere con él: el celular avisa
// "abre H!Play en la TV".
//
// Segundo plano (v1.7.0, Ola 2C): un foreground service
// (src/services/backgroundReceiver.ts) mantiene vivo el proceso
// cuando la app sale de primer plano, así que el servidor sigue
// escuchando. El servicio arranca al abrir la app y se para solo
// cuando ni se reproduce ni hay un dispositivo conectado. Tras
// reiniciar la TV hay que abrir H!Play una vez (ver
// backgroundReceiver.ts).
//
// Seguridad: LAN + token. El código de 6 dígitos solo se usa
// una vez para emparejar; cada comando lleva el token. HTTP
// sin cifrar en la red casera: un vecino dentro del WiFi
// podría ver el token, pero no puede mandar sin haberlo visto
// (ver spike §6). No exponer este puerto a internet: solo
// escucha en la red local.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Buffer } from 'buffer';
import { AppState } from 'react-native';
import Zeroconf from 'react-native-zeroconf';
import TcpSocket from 'react-native-tcp-socket';
import UdpSockets from 'react-native-udp';
import type { RemotePlayPayload } from './sendToTv';
import { TV_COMMAND_PORT, TV_DISCOVERY_PORT, TV_SERVICE_TYPE } from './sendToTv';

// backgroundReceiver se carga con require perezoso: ese módulo
// importa este (la tarea headless levanta el servidor con
// startTvReceiver), así que un import estático formaría un ciclo
// entre ambos. Todas las llamadas son en tiempo de ejecución,
// cuando ambos módulos ya están cargados.
const getBackgroundReceiver = (): typeof import('./backgroundReceiver') =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- require perezoso a propósito: evita el ciclo de imports con backgroundReceiver (ver arriba).
  require('./backgroundReceiver') as typeof import('./backgroundReceiver');

// Un dispositivo cuenta como "conectado" si mandó algo en los
// últimos 5 minutos: el celular consulta /status cada 5 s
// mientras envía, así que la actividad reciente es la señal de
// que hay alguien al otro lado. Pasado ese tiempo sin nada, el
// servicio en segundo plano se puede parar.
const DEVICE_CONNECTED_WINDOW_MS = 5 * 60 * 1000;

// Cada cuánto se revisa si hay un /play pendiente guardado por
// otro contexto JS (solo cuando este contexto no es dueño del
// servidor HTTP: ver startTvReceiver).
const PENDING_PLAY_POLL_MS = 3000;

const PAIR_CODE_KEY = 'hplay_tv_pair_code';

export const TV_NAME = 'H!Play TV';

const PAIRED_DEVICES_KEY = 'hplay_tv_paired_devices';

export interface PairedDevice {
  id: string;
  name: string;
  token: string;
  pairedAt: string;
}

export interface TvNowPlaying {
  playing: boolean;
  title: string | null;
  service: string | null;
  position: number;
  duration: number;
}

export interface TvReceiverState {
  running: boolean;
  name: string;
  ip: string | null;
  pairCode: string;
  pairedDevices: PairedDevice[];
  nowPlaying: TvNowPlaying;
}

type OnPlay = (payload: RemotePlayPayload) => void;

// Socket de un comando entrante, inferido del listener de
// createServer (el paquete no exporta el tipo Socket por
// nombre fuera de su namespace por defecto).
type CommandSocket = Parameters<
  NonNullable<Parameters<typeof TcpSocket.createServer>[1]>
>[0];

const randomCode = (): string =>
  String(Math.floor(100000 + Math.random() * 900000));

// Token aleatorio de 128 bits (32 hex). No es un secreto de
// grado bancario: es lo que impide que cualquiera en el WiFi
// mande videos a la TV sin el código (ver spike §6).
const randomToken = (): string => {
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += Math.floor(Math.random() * 0xffffffff)
      .toString(16)
      .padStart(8, '0');
  }
  return 'tok_' + out;
};

const emptyNowPlaying = (): TvNowPlaying => ({
  playing: false,
  title: null,
  service: null,
  position: 0,
  duration: 0,
});

let started = false;
let server: ReturnType<typeof TcpSocket.createServer> | null = null;
let udpSocket: ReturnType<typeof UdpSockets.createSocket> | null = null;
let zeroconf: Zeroconf | null = null;
let pairCode = randomCode();
let pairedDevices: PairedDevice[] = [];
let pairedLoaded = false;
let nowPlaying: TvNowPlaying = emptyNowPlaying();
let tvIp: string | null = null;
let onPlay: OnPlay | null = null;
// ¿Este contexto es dueño del servidor HTTP? Si el puerto lo
// tiene otro contexto (la tarea headless), este no sirve
// comandos y los /play llegan como pendientes.
let serverOwned = false;
// ¿Corre el receptor dentro de la tarea headless (sin UI)? En
// ese modo no se arranca el servicio (ya corre: por eso existe
// la tarea) ni se instala el listener de AppState.
let headlessMode = false;
// Último comando autorizado (o emparejamiento): define si hay
// un dispositivo conectado para el servicio en segundo plano.
let lastCommandAt = 0;
let pairCodeLoaded = false;
let appStateListenerReady = false;
let pendingPlayPoll: ReturnType<typeof setInterval> | null = null;

const listeners = new Set<(state: TvReceiverState) => void>();

export const getTvReceiverState = (): TvReceiverState => ({
  running: started,
  name: TV_NAME,
  ip: tvIp,
  pairCode,
  pairedDevices: [...pairedDevices],
  nowPlaying: { ...nowPlaying },
});

const emit = (): void => {
  const state = getTvReceiverState();
  listeners.forEach((cb) => cb(state));
};

export const subscribeTvReceiverState = (
  cb: (state: TvReceiverState) => void,
): (() => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

// Código nuevo de emparejamiento (Ajustes → "Generar código
// nuevo"). Los emparejamientos viejos siguen valiendo: el
// código solo se usa para emparejar, el token es lo que manda.
export const regeneratePairCode = (): void => {
  pairCode = randomCode();
  void savePairCode();
  emit();
};

const savePairCode = async (): Promise<void> => {
  try {
    await AsyncStorage.setItem(PAIR_CODE_KEY, pairCode);
  } catch {
    // Sin almacenamiento: el código solo vive en esta sesión.
  }
};

// El código se guarda para que sea el mismo en todos los
// contextos JS: la tarea headless valida el mismo código que
// muestra Ajustes (si cada contexto generara el suyo, el de la
// pantalla no valdría en segundo plano).
const loadPairCode = async (): Promise<void> => {
  if (pairCodeLoaded) {
    return;
  }
  pairCodeLoaded = true;
  try {
    const stored = await AsyncStorage.getItem(PAIR_CODE_KEY);
    if (stored && /^\d{6}$/.test(stored)) {
      pairCode = stored;
      return;
    }
    await savePairCode();
  } catch {
    // Sin almacenamiento: el código solo vive en esta sesión.
  }
};

export const forgetPairedDevice = async (id: string): Promise<void> => {
  pairedDevices = pairedDevices.filter((d) => d.id !== id);
  await savePairedDevices();
  emit();
};

const loadPairedDevices = async (): Promise<void> => {
  if (pairedLoaded) {
    return;
  }
  pairedLoaded = true;
  try {
    const raw = await AsyncStorage.getItem(PAIRED_DEVICES_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        pairedDevices = parsed as PairedDevice[];
      }
    }
  } catch {
    pairedDevices = [];
  }
};

const savePairedDevices = async (): Promise<void> => {
  try {
    await AsyncStorage.setItem(PAIRED_DEVICES_KEY, JSON.stringify(pairedDevices));
  } catch {
    // Sin almacenamiento: el emparejamiento no sobrevive.
  }
};

// ---- Actividad y segundo plano ----
// Cada comando autorizado (y cada emparejamiento) marca
// actividad del dispositivo: es lo que mantiene vivo el
// servicio en segundo plano mientras el celular está al otro
// lado. También rearranca el servicio si se había parado.
const noteDeviceActivity = (): void => {
  lastCommandAt = Date.now();
  if (!headlessMode) {
    void getBackgroundReceiver().ensureBackgroundReceiverService();
  }
};

// ¿Hay algo que cuidar en segundo plano? Reproducción en curso
// o dispositivo con actividad reciente. La tarea headless para
// el servicio cuando esto es falso (ver backgroundReceiver).
export const shouldKeepBackgroundService = (): boolean => {
  if (nowPlaying.playing) {
    return true;
  }
  return Date.now() - lastCommandAt < DEVICE_CONNECTED_WINDOW_MS;
};

// /play aceptado pero sin entregar (app en segundo plano o
// tarea headless): el título queda registrado pero sin marcar
// como "reproduciendo" hasta que el usuario toque la
// notificación y se entregue el comando.
export const markRemotePlayPending = (): void => {
  if (!started) {
    return;
  }
  nowPlaying = { ...nowPlaying, playing: false };
  emit();
};

const markRemotePlayActive = (): void => {
  if (!started) {
    return;
  }
  nowPlaying = { ...nowPlaying, playing: true };
  emit();
};

// Entrega de /play según el estado de la app. En primer plano
// navega directo (comportamiento v1); en segundo plano no se
// puede abrir el Player (BAL, Android 10+): el comando queda
// pendiente y la notificación lo anuncia (ver backgroundReceiver).
const deliverPlay = (payload: RemotePlayPayload): void => {
  if (headlessMode || AppState.currentState !== 'active') {
    markRemotePlayPending();
    void getBackgroundReceiver().storePendingPlay(payload);
    void getBackgroundReceiver().notifyPendingPlay(payload);
    return;
  }
  onPlay?.(payload);
};

// Entrega un /play pendiente al volver a primer plano (o al
// arrancar, si otro contexto lo guardó). Se llama desde el
// listener de AppState, desde el arranque y desde el sondeo
// cuando este contexto no es dueño del servidor.
const deliverPendingPlay = async (): Promise<void> => {
  if (!onPlay) {
    return;
  }
  const pending = await getBackgroundReceiver().loadPendingPlay();
  if (!pending) {
    return;
  }
  await getBackgroundReceiver().clearPendingPlay();
  markRemotePlayActive();
  onPlay(pending);
  void getBackgroundReceiver().resetPlayNotification();
};

const setupAppStateListener = (): void => {
  if (appStateListenerReady) {
    return;
  }
  appStateListenerReady = true;
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      void deliverPendingPlay();
    } else if (state === 'background') {
      // Al salir a segundo plano, si hay algo que cuidar, se
      // asegura el servicio por si se había parado estando en
      // primer plano (arrancarlo desde segundo plano ya no se
      // puede: Android 12+ lo rechaza).
      if (shouldKeepBackgroundService()) {
        void getBackgroundReceiver().ensureBackgroundReceiverService();
      }
    }
  });
};

const setupPendingPlayPoll = (): void => {
  if (pendingPlayPoll) {
    return;
  }
  pendingPlayPoll = setInterval(() => {
    if (AppState.currentState === 'active') {
      void deliverPendingPlay();
    }
  }, PENDING_PLAY_POLL_MS);
};

// ---- HTTP mínimo sobre el socket TCP ----
// Un request por buffer (fetch no hace pipelining en la
// práctica, pero el bucle lo soporta). Sin Content-Length no
// se contesta: se espera a que llegue el cuerpo entero.
interface HttpRequest {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: string;
}

const parseRequests = (
  buffer: string,
): { requests: HttpRequest[]; rest: string } => {
  const requests: HttpRequest[] = [];
  let rest = buffer;
  for (;;) {
    const headEnd = rest.indexOf('\r\n\r\n');
    if (headEnd === -1) {
      break;
    }
    const head = rest.slice(0, headEnd);
    const lines = head.split('\r\n');
    const [method, rawPath] = (lines[0] || '').split(' ');
    const headers: Record<string, string> = {};
    for (let i = 1; i < lines.length; i++) {
      const sep = lines[i].indexOf(':');
      if (sep > 0) {
        headers[lines[i].slice(0, sep).trim().toLowerCase()] =
          lines[i].slice(sep + 1).trim();
      }
    }
    const length = parseInt(headers['content-length'] || '0', 10) || 0;
    const bodyStart = headEnd + 4;
    if (rest.length < bodyStart + length) {
      break;
    }
    requests.push({
      method: (method || '').toUpperCase(),
      path: (rawPath || '/').split('?')[0],
      headers,
      body: rest.slice(bodyStart, bodyStart + length),
    });
    rest = rest.slice(bodyStart + length);
  }
  return { requests, rest };
};

const jsonBody = (obj: unknown): string => JSON.stringify(obj);

const sendJson = (
  socket: CommandSocket,
  status: number,
  obj: unknown,
): void => {
  const body = jsonBody(obj);
  const reason =
    status === 200 ? 'OK' : status === 400 ? 'Bad Request' : status === 401 ? 'Unauthorized' : 'Not Found';
  const head =
    'HTTP/1.1 ' + status + ' ' + reason + '\r\n' +
    'Content-Type: application/json\r\n' +
    'Content-Length: ' + Buffer.byteLength(body, 'utf8') + '\r\n' +
    'Connection: keep-alive\r\n\r\n';
  try {
    socket.write(head + body);
  } catch {
    // El celular ya se fue: nada que contestar.
  }
};

const readJsonBody = (body: string): Record<string, unknown> => {
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // JSON inválido: se trata como cuerpo vacío.
  }
  return {};
};

const handleRequest = (
  socket: CommandSocket,
  req: HttpRequest,
): void => {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';

  // Emparejamiento: la única ruta sin token. El código es el
  // que la TV muestra en Ajustes → "Enviar a TV".
  if (req.path === '/pair' && req.method === 'POST') {
    const body = readJsonBody(req.body);
    if (body.code !== pairCode) {
      sendJson(socket, 401, { ok: false, error: 'code_incorrecto' });
      return;
    }
    const deviceName =
      typeof body.deviceName === 'string' && body.deviceName
        ? body.deviceName
        : 'Celular H!Play';
    const newToken = randomToken();
    const id =
      deviceName + ' · ' + newToken.slice(4, 10);
    pairedDevices = pairedDevices.filter((d) => d.name !== deviceName);
    pairedDevices.push({
      id,
      name: deviceName,
      token: newToken,
      pairedAt: new Date().toISOString(),
    });
    void savePairedDevices();
    emit();
    noteDeviceActivity();
    sendJson(socket, 200, { ok: true, token: newToken });
    return;
  }

  // Todo lo demás exige token válido. Sin token, 401 y no se
  // hace nada (ni siquiera se lee el cuerpo).
  const known = pairedDevices.some((d) => d.token === token);
  if (!known) {
    sendJson(socket, 401, { ok: false, error: 'no_autorizado' });
    return;
  }
  noteDeviceActivity();

  if (req.path === '/play' && req.method === 'POST') {
    const body = readJsonBody(req.body);
    const tmdbId = typeof body.tmdbId === 'number' ? body.tmdbId : NaN;
    const title = typeof body.title === 'string' ? body.title : '';
    const type = body.type === 'tv' ? 'tv' : body.type === 'movie' ? 'movie' : '';
    const service = typeof body.service === 'string' ? body.service : '';
    const lang = typeof body.lang === 'string' ? body.lang : 'LAT';
    if (!tmdbId || !title || !type || !service) {
      sendJson(socket, 400, {
        ok: false,
        error: 'faltan_campos',
        missing: [
          ...(tmdbId ? [] : ['tmdbId']),
          ...(title ? [] : ['title']),
          ...(type ? [] : ['type']),
          ...(service ? [] : ['service']),
        ],
      });
      return;
    }
    const payload: RemotePlayPayload = {
      tmdbId,
      type,
      title,
      year: typeof body.year === 'string' ? body.year : '',
      poster: typeof body.poster === 'string' ? body.poster : null,
      season: typeof body.season === 'number' && body.season > 0 ? body.season : 1,
      episode: typeof body.episode === 'number' && body.episode > 0 ? body.episode : 1,
      service,
      lang,
      resumePosition:
        typeof body.resumePosition === 'number' && body.resumePosition > 0
          ? Math.floor(body.resumePosition)
          : 0,
    };
    nowPlaying = {
      playing: true,
      title: payload.title,
      service: payload.service,
      position: payload.resumePosition,
      duration: 0,
    };
    emit();
    // La navegación a Player la hace AppProvider (onPlay): el
    // receptor no sabe de navegación y no toca perfiles. El
    // filtro de perfil niño lo aplica AppProvider antes de
    // navegar (ver AppProvider). En segundo plano el comando no
    // navega: queda pendiente y se entrega al volver a primer
    // plano (ver deliverPlay).
    deliverPlay(payload);
    sendJson(socket, 200, { ok: true });
    return;
  }

  if (req.path === '/status' && req.method === 'GET') {
    sendJson(socket, 200, { ok: true, ...nowPlaying });
    return;
  }

  if (req.path === '/pause' && req.method === 'POST') {
    nowPlaying = { ...nowPlaying, playing: false };
    emit();
    sendJson(socket, 200, { ok: true });
    return;
  }

  if (req.path === '/stop' && req.method === 'POST') {
    nowPlaying = emptyNowPlaying();
    emit();
    sendJson(socket, 200, { ok: true });
    return;
  }

  sendJson(socket, 404, { ok: false, error: 'no_encontrado' });
};

// ---- Progreso real para GET /status ----
// PlayerView reporta el minuto cada vez que cambia el segundo
// (handleTime) y al cerrar el reproductor. Son solo escrituras
// en el estado del módulo: en el celular no se lee nunca y no
// cuestan re-render.
export const updateTvPlaybackStatus = (position: number, duration: number): void => {
  if (!started) {
    return;
  }
  if (nowPlaying.position === position && nowPlaying.duration === duration) {
    return;
  }
  nowPlaying = { ...nowPlaying, position, duration };
  // Reproduciendo: el servicio en segundo plano debe estar
  // corriendo para que la película no se corte al salir a la
  // pantalla principal. Es barato: ensure no hace nada si ya
  // corre (y en modo headless no aplica).
  if (nowPlaying.playing && !headlessMode) {
    void getBackgroundReceiver().ensureBackgroundReceiverService();
  }
  // Sin emit(): el estado cambia cada segundo y Ajustes no
  // necesita re-renderizar por eso.
};

export const reportTvPlaybackStopped = (): void => {
  if (!started) {
    return;
  }
  nowPlaying = { ...nowPlaying, playing: false };
  emit();
};

// ---- Arranque / parada ----
// Servidor HTTP de comandos. Devuelve si este contexto se quedó
// con el puerto: si otro contexto (la tarea headless) ya lo
// tiene, el servidor no se levanta aquí y los /play llegan por
// el comando pendiente (ver deliverPendingPlay).
const startCommandServer = (): Promise<boolean> =>
  new Promise((resolve) => {
    let settled = false;
    const done = (ok: boolean): void => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    // Si ni 'listening' ni 'error' llegan, no se queda colgado
    // el arranque: a los 5 s se sigue sin servidor.
    const timer = setTimeout(() => done(false), 5000);
    try {
      server = TcpSocket.createServer((socket) => {
        let buffer = '';
        socket.on('data', (data: unknown) => {
          buffer += String(data);
          const { requests, rest } = parseRequests(buffer);
          buffer = rest;
          requests.forEach((req) => handleRequest(socket, req));
        });
        socket.on('error', () => {
          try {
            socket.destroy();
          } catch {
            // Ya cerrado.
          }
        });
      });
      server.on('error', () => {
        // El puerto no se pudo abrir (p. ej. otro contexto lo
        // tiene): este contexto no sirve comandos, pero el
        // receptor sigue "corriendo" (el otro contexto sirve) y
        // los /play llegan por el comando pendiente. Si el
        // servidor se cae DESPUÉS de arrancar, el receptor sí
        // queda parado en este contexto.
        clearTimeout(timer);
        const wasListening = serverOwned;
        server = null;
        serverOwned = false;
        if (wasListening) {
          started = false;
        }
        emit();
        done(false);
      });
      server.on('listening', () => {
        clearTimeout(timer);
        serverOwned = true;
        done(true);
      });
      server.listen({ port: TV_COMMAND_PORT, host: '0.0.0.0' });
    } catch {
      clearTimeout(timer);
      server = null;
      serverOwned = false;
      done(false);
    }
  });

export interface StartTvReceiverOptions {
  // La tarea headless levanta el receptor sin UI: no arranca el
  // servicio (ya corre: por eso existe la tarea), no instala el
  // listener de AppState ni el sondeo de pendientes.
  headless?: boolean;
}

export const startTvReceiver = async (
  onPlayRequest: OnPlay,
  options?: StartTvReceiverOptions,
): Promise<void> => {
  if (started) {
    onPlay = onPlayRequest;
    // Si la tarea headless lo había levantado y luego monta la
    // UI en este mismo contexto, la UI toma el mando.
    headlessMode = options?.headless === true;
    return;
  }
  started = true;
  headlessMode = options?.headless === true;
  onPlay = onPlayRequest;
  await loadPairedDevices();
  await loadPairCode();

  // 1) Servidor HTTP de comandos.
  serverOwned = await startCommandServer();

  // 2) Descubrimiento UDP: responde al broadcast del celular.
  try {
    udpSocket = UdpSockets.createSocket({ type: 'udp4' });
    udpSocket.on('message', (msg: unknown, rinfo: { address: string; port: number }) => {
      try {
        const data: unknown = JSON.parse(String(msg));
        if (
          data &&
          typeof data === 'object' &&
          (data as { type?: unknown }).type === 'hplay-discover'
        ) {
          const reply = JSON.stringify({
            type: 'hplay-tv',
            name: TV_NAME,
            version: 1,
            commandPort: TV_COMMAND_PORT,
          });
          udpSocket?.send(reply, undefined, undefined, rinfo.port, rinfo.address);
        }
      } catch {
        // Mensaje no JSON: se ignora.
      }
    });
    udpSocket.on('error', () => {
      // UDP no disponible: queda mDNS.
    });
    udpSocket.bind(TV_DISCOVERY_PORT);
  } catch {
    // Sin UDP: queda mDNS.
  }

  // 3) mDNS: la TV se anuncia como `_hplay._tcp`.
  try {
    zeroconf = new Zeroconf();
    zeroconf.addListener('error', () => {
      // mDNS falló en esta red: queda el UDP.
    });
    const published = await zeroconf.publishService({
      type: TV_SERVICE_TYPE,
      protocol: 'tcp',
      domain: 'local.',
      name: TV_NAME,
      port: TV_COMMAND_PORT,
      txt: { v: '1' },
    });
    const ipv4 = published.addresses?.find((a) => a.indexOf(':') === -1) || null;
    if (ipv4) {
      tvIp = ipv4;
    }
  } catch {
    // Sin mDNS: queda el UDP + la IP manual.
  }
  emit();

  if (headlessMode) {
    return;
  }

  // 4) Servicio en segundo plano: arranca al abrir la app y se
  // mantiene solo mientras se reproduce o hay un dispositivo
  // conectado (la tarea lo para cuando ya no hay nada que
  // cuidar; ver backgroundReceiver).
  void getBackgroundReceiver().ensureBackgroundReceiverService();

  // 5) Al volver a primer plano se entrega el /play que llegó
  // en segundo plano (la notificación lo anunció). Al salir a
  // segundo plano, si hay algo que cuidar, se asegura el
  // servicio por si se había parado estando en primer plano.
  setupAppStateListener();

  // 6) Si otro contexto es dueño del servidor (no se pudo abrir
  // el puerto aquí), los /play llegan como pendientes: se sondea
  // cada poco para entregarlos en cuanto la app está activa.
  if (!serverOwned) {
    setupPendingPlayPoll();
  }

  // 7) Puede haber un /play pendiente de antes de abrir la app
  // (guardado por la tarea headless): se entrega si ya estamos
  // en primer plano; si no, lo entrega el listener de AppState.
  if (AppState.currentState === 'active') {
    void deliverPendingPlay();
  }
};

export const stopTvReceiver = (): void => {
  started = false;
  onPlay = null;
  serverOwned = false;
  headlessMode = false;
  if (pendingPlayPoll) {
    clearInterval(pendingPlayPoll);
    pendingPlayPoll = null;
  }
  try {
    server?.close();
  } catch {
    // Ya cerrado.
  }
  server = null;
  try {
    udpSocket?.close();
  } catch {
    // Ya cerrado.
  }
  udpSocket = null;
  if (zeroconf) {
    try {
      void zeroconf.unpublishService(TV_NAME);
    } catch {
      // Ya despublicado.
    }
    try {
      zeroconf.removeAllListeners();
    } catch {
      // Sin listeners.
    }
  }
  zeroconf = null;
  // El servicio en segundo plano ya no tiene nada que cuidar.
  void getBackgroundReceiver().stopBackgroundService();
  emit();
};
