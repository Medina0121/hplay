// Enviar a TV (v1.7.0, Ola 2C): receptor en segundo plano en la TV.
//
// Un foreground service mantiene vivo el proceso de H!Play cuando
// la app sale de primer plano, y con él el servidor HTTP + mDNS +
// UDP de src/services/tvReceiver.ts. Sin el servicio, Android
// puede matar el proceso en cualquier momento y el celular deja
// de encontrar la TV.
//
// Cómo funciona:
// - La librería es react-native-background-actions 4.2.0. Su
//   tarea Headless JS (backgroundReceiverTask) corre mientras el
//   servicio vive; en el caso normal corre en el mismo contexto
//   JS que la UI, así que el servidor que levantó tvReceiver
//   sigue escuchando sin más. Solo si el receptor no corre en
//   este contexto (el contexto de la UI murió y el proceso
//   sigue), la tarea levanta el servidor ella misma con la misma
//   función startTvReceiver (no hay un segundo servidor).
// - Tipos: mediaPlayback mientras se reproduce una película y
//   connectedDevice mientras hay un dispositivo conectado; ambos
//   sin límite de horas. dataSync NO se usa: en API 35+ tiene un
//   presupuesto de 6 h cada 24 h y al agotarse el sistema para
//   el servicio; nada de lo que hace el receptor es una
//   transferencia de datos. Ver spike-enviar-a-tv-segundo-plano.md §7.2.
// - Ciclo de vida: el servicio arranca cuando la TV abre H!Play
//   (ver startTvReceiver) y la tarea lo para solo cuando ya no
//   hay nada que cuidar: ni reproducción ni dispositivo con
//   actividad reciente (ver shouldKeepBackgroundService en
//   tvReceiver). Si el usuario vuelve a reproducir o el celular
//   vuelve a mandar, el servicio se rearranca.
//
// Límites duros (Android, no se pueden rodear desde aquí):
// - Tras reiniciar la TV hay que abrir H!Play una vez: desde
//   API 31 una app no puede arrancar un foreground service
//   estando en segundo plano, y en API 35 BOOT_COMPLETED no puede
//   lanzar servicios mediaPlayback. No hay auto-arranque.
// - Al llegar /play con la app en segundo plano, la película NO
//   se abre sola: Android 10+ (BAL) lo prohíbe para un foreground
//   service. Vía implementada: el servicio publica una
//   notificación con contentIntent (notifyPendingPlay) y el
//   comando queda guardado como pendiente (storePendingPlay); un
//   toque en el control abre la app y tvReceiver entrega el
//   comando al volver a primer plano y navega a Player.
// - Alternativa NO implementada: el permiso SYSTEM_ALERT_WINDOW
//   ("mostrar sobre otras apps") sí permitiría lanzar el Player
//   directo desde el servicio, sin toque. No se implementa
//   porque exige un paso manual en Ajustes de la TV (Apps ->
//   Acceso especial -> Mostrar sobre otras apps) y un
//   startActivity desde segundo plano que en TV es frágil; si
//   Toon lo quiere, es añadir el permiso y lanzar la actividad
//   desde la tarea con el intent de H!Play.
// - Full-screen intent no sirve en TV: solo auto-lanza con el
//   dispositivo bloqueado; en TV degrada a notificación.
//
// La notificación permanente es obligatoria para un foreground
// service. En la TV aparece en el panel de notificaciones; hay
// que verificar en la TV real cómo se ve (no se pudo probar
// aquí: no hay dispositivos).

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import BackgroundActions from 'react-native-background-actions';
import {
  getTvReceiverState,
  markRemotePlayPending,
  shouldKeepBackgroundService,
  startTvReceiver,
} from './tvReceiver';
import type { RemotePlayPayload } from './sendToTv';

// Nombre de la tarea headless. La librería le añade el número
// de arranque (HPlayTvReceiver1, HPlayTvReceiver2…): no se puede
// fijar un nombre exacto, y por eso tras morir el proceso el
// servicio redeliverado no puede re-registrar la tarea: hay que
// abrir H!Play una vez, igual que tras reiniciar.
const TASK_NAME = 'HPlayTvReceiver';

const SERVICE_TASK_TITLE = 'H!Play';
const SERVICE_TASK_DESC = 'Listo para recibir videos del celular';

// Deep link que abre la app al tocar la notificación. No hace
// falta un manejador de enlaces: basta con que la app vuelva a
// primer plano; tvReceiver entrega el /play pendiente al
// detectar el cambio a activo.
const REMOTE_PLAY_LINKING_URI = 'hplay://remote-play';

// El servicio se revisa cada 30 s: si ya no hay nada que
// cuidar, la tarea termina y el servicio se para.
const TASK_CHECK_INTERVAL_MS = 30 * 1000;

// Un arranque fallido no se reintenta hasta pasado este tiempo:
// si el sistema lo rechaza (p. ej. E_START_NOT_ALLOWED), no se
// le insiste cada segundo.
const START_RETRY_COOLDOWN_MS = 60 * 1000;

// /play pendiente, guardado en AsyncStorage para que sobreviva
// al cambio de contexto JS (la tarea headless y la UI no
// comparten el estado en memoria).
const PENDING_PLAY_KEY = 'hplay_tv_pending_play';

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export const storePendingPlay = async (payload: RemotePlayPayload): Promise<void> => {
  try {
    await AsyncStorage.setItem(PENDING_PLAY_KEY, JSON.stringify(payload));
  } catch {
    // Sin almacenamiento: el comando pendiente se pierde y el
    // usuario tendrá que mandarlo de nuevo.
  }
};

export const loadPendingPlay = async (): Promise<RemotePlayPayload | null> => {
  try {
    const raw = await AsyncStorage.getItem(PENDING_PLAY_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as { tmdbId?: unknown }).tmdbId === 'number' &&
      typeof (parsed as { title?: unknown }).title === 'string'
    ) {
      return parsed as RemotePlayPayload;
    }
  } catch {
    // Contenido corrupto: se trata como si no hubiera nada.
  }
  return null;
};

export const clearPendingPlay = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(PENDING_PLAY_KEY);
  } catch {
    // Ya no está o no se puede borrar: el próximo arranque lo
    // vuelve a intentar.
  }
};

// Notificación "toca para reproducir": al llegar /play en
// segundo plano, la notificación permanente cambia su texto al
// título y su contentIntent abre la app (linkingURI). Al
// entregar el comando, resetPlayNotification devuelve el texto
// genérico.
export const notifyPendingPlay = async (payload: RemotePlayPayload): Promise<void> => {
  if (Platform.OS !== 'android') {
    return;
  }
  if (!BackgroundActions.isRunning()) {
    return;
  }
  try {
    await BackgroundActions.updateNotification({
      taskTitle: SERVICE_TASK_TITLE,
      taskDesc: 'Toca para reproducir ' + payload.title,
      linkingURI: REMOTE_PLAY_LINKING_URI,
    });
  } catch {
    // Sin servicio no hay notificación que actualizar: el
    // comando pendiente se entrega igual al abrir la app.
  }
};

export const resetPlayNotification = async (): Promise<void> => {
  if (Platform.OS !== 'android') {
    return;
  }
  if (!BackgroundActions.isRunning()) {
    return;
  }
  try {
    await BackgroundActions.updateNotification({
      taskTitle: SERVICE_TASK_TITLE,
      taskDesc: SERVICE_TASK_DESC,
      linkingURI: REMOTE_PLAY_LINKING_URI,
    });
  } catch {
    // La notificación queda con el texto del título: tocarla
    // sigue abriendo la app, solo el texto queda desactualizado.
  }
};

// Lo que hace la tarea headless al recibir /play: en este
// contexto no hay navegación (no hay UI montada), así que el
// comando queda pendiente y la notificación lo anuncia.
const headlessOnPlay = (payload: RemotePlayPayload): void => {
  markRemotePlayPending();
  void storePendingPlay(payload);
  void notifyPendingPlay(payload);
};

// Tarea Headless JS del servicio. NO debe resolver mientras
// haya algo que cuidar: al resolver, la librería para el
// servicio (ver _generateTask en react-native-background-actions).
export const backgroundReceiverTask = async (): Promise<void> => {
  // Si el receptor no corre en este contexto JS, este contexto
  // se convierte en su dueño: levanta el servidor HTTP + mDNS +
  // UDP con la misma función que usa la UI (startTvReceiver),
  // sin duplicar el servidor. En el caso normal el receptor ya
  // corre en el contexto de la UI y esto no hace nada.
  if (!getTvReceiverState().running) {
    try {
      await startTvReceiver(headlessOnPlay, { headless: true });
    } catch {
      // El puerto puede estar ocupado por otro contexto: se
      // reintenta en el bucle de vigilancia.
    }
  }

  for (;;) {
    await sleep(TASK_CHECK_INTERVAL_MS);
    if (!shouldKeepBackgroundService()) {
      // Ni reproducción ni dispositivo conectado: la tarea
      // termina y el servicio se para. El receptor sigue
      // funcionando mientras la app esté en primer plano; si
      // está en segundo plano, el proceso ya puede morir (es el
      // comportamiento pedido: segundo plano solo mientras hay
      // algo que cuidar).
      return;
    }
    if (!getTvReceiverState().running) {
      try {
        await startTvReceiver(headlessOnPlay, { headless: true });
      } catch {
        // Próximo ciclo.
      }
    }
  }
};

let lastStartAttempt = 0;

// Arranca el servicio si no corre. Solo se llama desde primer
// plano o con la app visible (al abrir la TV, al emparejar, al
// mandar /play, al empezar a reproducir): desde segundo plano
// Android 12+ lo rechaza con E_START_NOT_ALLOWED y se ignora
// (el receptor sigue en primer plano).
export const ensureBackgroundReceiverService = async (): Promise<void> => {
  if (Platform.OS !== 'android') {
    return;
  }
  if (BackgroundActions.isRunning()) {
    return;
  }
  const now = Date.now();
  if (now - lastStartAttempt < START_RETRY_COOLDOWN_MS) {
    return;
  }
  lastStartAttempt = now;
  try {
    await BackgroundActions.start(backgroundReceiverTask, {
      taskName: TASK_NAME,
      taskTitle: SERVICE_TASK_TITLE,
      taskDesc: SERVICE_TASK_DESC,
      taskIcon: { name: 'ic_launcher', type: 'mipmap' },
      color: '#8B5CF6',
      linkingURI: REMOTE_PLAY_LINKING_URI,
      foregroundServiceType: ['mediaPlayback', 'connectedDevice'],
    });
  } catch (e: unknown) {
    // E_START_NOT_ALLOWED, E_PERMISSION o E_START_FAILED: el
    // receptor sigue funcionando en primer plano; el segundo
    // plano simplemente no queda cubierto hasta el próximo
    // intento. Se deja constancia en logcat para diagnosticarlo
    // en la TV (no hay otra forma de verlo).
    console.warn('[H!Play] No se pudo arrancar el servicio en segundo plano:', e);
  }
};

export const stopBackgroundService = async (): Promise<void> => {
  if (!BackgroundActions.isRunning()) {
    return;
  }
  try {
    await BackgroundActions.stop();
  } catch {
    // Ya parado.
  }
};
