// Config plugin propio (v1.7.0, Ola 2C): declara el <service> de
// react-native-background-actions con el tipo de foreground service
// que usa el receptor de Enviar a TV en segundo plano.
//
// Por qué hace falta un plugin: el tipo de un foreground service
// (android:foregroundServiceType) no se puede poner en app.json;
// va en el AndroidManifest y solo llega ahí en el prebuild.
//
// Cómo funciona:
// - La librería ya declara el servicio en SU manifest
//   (node_modules/react-native-background-actions/android/src/main/
//   AndroidManifest.xml: <service android:name=".RNBackgroundActionsTask"/>)
//   y el manifest merger lo combina con el de la app en el build
//   de Gradle. Este plugin añade la misma declaración en el
//   manifest de la app con el foregroundServiceType, y el merger
//   fusiona ambas en un solo <service>.
// - El nombre se declara completo
//   (com.asterinet.react.bgactions.RNBackgroundActionsTask) para
//   que el merger lo identifique sin ambigüedad con el ".RNBackgroundActionsTask"
//   relativo de la librería.
//
// Tipos (ver spike-enviar-a-tv-segundo-plano.md §7.2):
// - mediaPlayback: mientras se reproduce una película (sin límite
//   de horas).
// - connectedDevice: mientras un dispositivo está conectado y la
//   TV espera órdenes (sin límite de horas; su prerrequisito es el
//   permiso CHANGE_WIFI_MULTICAST_STATE, que la app ya necesita
//   para mDNS).
// - dataSync NO se incluye a propósito: en API 35+ tiene un
//   presupuesto de 6 h cada 24 h y al agotarse el sistema para el
//   servicio (onTimeout). Nada de lo que hace el receptor es una
//   transferencia de datos: reproducir es mediaPlayback y esperar
//   órdenes es connectedDevice.
// Los permisos de cada tipo van en app.json (android.permissions),
// no aquí: Expo los añade al manifest en el prebuild.
//
// Seguro para CNG: solo toca el AndroidManifest con
// withAndroidManifest; no escribe ningún archivo ni crea
// android/ o ios/ a mano. El build de GitHub hace prebuild y el
// plugin se evalúa ahí.

const { withAndroidManifest } = require('@expo/config-plugins');
const { getMainApplicationOrThrow } = require('@expo/config-plugins/build/android/Manifest');

// Nombre completo del servicio de la librería (su manifest lo
// declara relativo a su paquete: ".RNBackgroundActionsTask").
const SERVICE_NAME = 'com.asterinet.react.bgactions.RNBackgroundActionsTask';

// Tipos por defecto: los dos que usa el receptor (ver arriba).
const DEFAULT_TYPES = ['mediaPlayback', 'connectedDevice'];

const withForegroundService = (config, props = {}) => {
  const types = Array.isArray(props.foregroundServiceTypes) && props.foregroundServiceTypes.length > 0
    ? props.foregroundServiceTypes
    : DEFAULT_TYPES;

  return withAndroidManifest(config, (config) => {
    const mainApplication = getMainApplicationOrThrow(config.modResults);
    const services = mainApplication.service || (mainApplication.service = []);
    const existing = services.find((entry) => {
      const name = entry.$ && entry.$['android:name'];
      return name === SERVICE_NAME || name === '.RNBackgroundActionsTask';
    });
    if (existing) {
      // Ya estaba declarado (p. ej. prebuild sin --clean): solo
      // se fija el tipo, sin duplicar el <service>.
      existing.$['android:foregroundServiceType'] = types.join('|');
    } else {
      services.push({
        $: {
          'android:name': SERVICE_NAME,
          'android:foregroundServiceType': types.join('|'),
        },
      });
    }
    return config;
  });
};

module.exports = withForegroundService;
