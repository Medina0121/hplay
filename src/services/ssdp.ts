// Descubrimiento SSDP propio con react-native-udp (M-SEARCH).
//
// Antes esto lo hacía expo-ssdp 0.0.4, pero esa librería trae
// compileSdk 35 fijo en su build.gradle y el SDK 58 exige compilar
// contra API 36/37: la build de la 1.7.0 murió en
// :expo-ssdp:checkReleaseAarMetadata. Como react-native-udp ya es
// dependencia (descubrimiento de Enviar a TV), el M-SEARCH se hace
// aquí a mano y se elimina una dependencia nativa completa.
//
// Cómo funciona SSDP: se manda un datagrama UDP con formato
// HTTP a la dirección multicast 239.255.255.250:1900 pidiendo
// dispositivos de un tipo (ST). Cada TV que coincida responde por
// unicast con cabeceras LOCATION (URL de su descripción XML) y
// USN (identificador único). También se manda a broadcast
// 255.255.255.255 por si el router bloquea multicast, y la sonda
// se repite a mitad de la ventana porque UDP no garantiza entrega.

import UdpSockets from 'react-native-udp';

export interface SsdpDevice {
  address: string;
  location?: string;
  usn?: string;
  st?: string;
}

const SSDP_MULTICAST = '239.255.255.250';
const SSDP_BROADCAST = '255.255.255.255';
const SSDP_PORT = 1900;
// Tipo UPnP de una TV que reproduce contenido (DLNA MediaRenderer).
const MEDIA_RENDERER = 'urn:schemas-upnp-org:device:MediaRenderer:1';
// MX: segundos máximos que la TV puede tardar en responder
// (reparte las respuestas para no saturar la red).
const MX_SECONDS = 3;

const mSearchPacket = (host: string): string =>
  'M-SEARCH * HTTP/1.1\r\n' +
  `HOST: ${host}:${SSDP_PORT}\r\n` +
  'MAN: "ssdp:discover"\r\n' +
  `MX: ${MX_SECONDS}\r\n` +
  `ST: ${MEDIA_RENDERER}\r\n` +
  '\r\n';

// Parsea las cabeceras de una respuesta SSDP ("CLAVE: valor").
// Devuelve null si no trae LOCATION, que es lo único que el
// descubrimiento DLNA necesita para seguir.
const parseResponse = (raw: string, address: string): SsdpDevice | null => {
  const headers = new Map<string, string>();
  for (const line of raw.split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon <= 0) {
      continue;
    }
    const key = line.slice(0, colon).trim().toUpperCase();
    const value = line.slice(colon + 1).trim();
    if (key && value && !headers.has(key)) {
      headers.set(key, value);
    }
  }
  const location = headers.get('LOCATION');
  if (!location) {
    return null;
  }
  return {
    address,
    location,
    usn: headers.get('USN'),
    st: headers.get('ST'),
  };
};

/**
 * Busca TVs DLNA (MediaRenderer) en la red local durante
 * `timeoutMs` y devuelve las respuestas sin duplicados.
 * Lanza Error si el socket UDP no se puede abrir.
 */
export const searchMediaRenderers = (
  timeoutMs: number,
): Promise<SsdpDevice[]> =>
  new Promise<SsdpDevice[]>((resolve, reject) => {
    const found = new Map<string, SsdpDevice>();
    let socket: ReturnType<typeof UdpSockets.createSocket> | null = null;
    let repeatTimer: ReturnType<typeof setTimeout> | null = null;
    let doneTimer: ReturnType<typeof setTimeout> | null = null;
    let settled = false;

    const finish = (error?: Error): void => {
      if (settled) {
        return;
      }
      settled = true;
      if (repeatTimer !== null) {
        clearTimeout(repeatTimer);
      }
      if (doneTimer !== null) {
        clearTimeout(doneTimer);
      }
      try {
        socket?.close();
      } catch {
        // El socket ya estaba cerrado.
      }
      if (error) {
        reject(error);
      } else {
        resolve([...found.values()]);
      }
    };

    const probe = (): void => {
      if (!socket) {
        return;
      }
      // Multicast es la vía estándar; broadcast es el respaldo
      // para routers que filtran multicast. Si una falla, la
      // otra puede llegar igual.
      try {
        socket.send(
          mSearchPacket(SSDP_MULTICAST),
          undefined,
          undefined,
          SSDP_PORT,
          SSDP_MULTICAST,
        );
      } catch {
        // Sin multicast: queda broadcast.
      }
      try {
        socket.send(
          mSearchPacket(SSDP_BROADCAST),
          undefined,
          undefined,
          SSDP_PORT,
          SSDP_BROADCAST,
        );
      } catch {
        // Sin broadcast: queda multicast.
      }
    };

    try {
      socket = UdpSockets.createSocket({ type: 'udp4' });
    } catch {
      reject(new Error('No se pudo abrir el socket UDP para buscar teles DLNA.'));
      return;
    }

    socket.on('error', () => {
      // Si ya llegó alguna respuesta, se entrega lo encontrado;
      // el error solo importa cuando no hay nada.
      if (found.size === 0) {
        finish(new Error('No se pudo buscar teles DLNA por UDP.'));
      } else {
        finish();
      }
    });
    socket.on('message', (msg: unknown, rinfo: { address: string }) => {
      const device = parseResponse(String(msg), rinfo.address);
      if (!device) {
        return;
      }
      const key = device.location || device.usn || device.address;
      if (!found.has(key)) {
        found.set(key, device);
      }
    });
    socket.bind(() => {
      try {
        socket?.setBroadcast(true);
      } catch {
        // Sin broadcast el multicast sigue funcionando.
      }
      try {
        // Unirse al grupo multicast ayuda a recibir en redes
        // donde el router exige membresía; las respuestas
        // unicast llegan de todos modos.
        socket?.addMembership(SSDP_MULTICAST);
      } catch {
        // Sin membresía: las respuestas unicast no la necesitan.
      }
      probe();
      repeatTimer = setTimeout(probe, Math.floor(timeoutMs / 2));
      doneTimer = setTimeout(() => finish(), timeoutMs);
    });
  });
