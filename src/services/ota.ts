// Actualizaciones por aire con EAS Update (v1.4.0, Fase 3).
//
// HONESTO: esto solo funciona si el proyecto está vinculado con
// Expo: la URL de abajo tiene que ser la real (la genera
// `npx eas-cli@latest update:configure`, ver README, sección
// "Actualizaciones por aire (EAS Update)"). Mientras siga el
// marcador REEMPLAZAR-CON-PROJECT-ID, `Updates.isEnabled` es
// falso, estas funciones devuelven 'not-configured' y la app sigue
// con el aviso de APK de GitHub, sin romperse ni mostrar errores.
//
// Todo con try/catch y con importación dinámica: en Expo Go o en
// desarrollo, checkForUpdateAsync rechaza la promesa (la API
// completa solo existe en builds release) y eso no debe tumbar
// la app. `expo-updates` ~58.0.23 (docs versionados SDK 58:
// isEnabled, checkForUpdateAsync, fetchUpdateAsync, reloadAsync).

// ESTA URL TIENE QUE COINCIDIR con `updates.url` de app.json.
// Cuando `update:configure` genere el projectId real, hay que
// cambiarla en LOS DOS sitios.
export const OTA_UPDATES_URL = 'https://u.expo.dev/REEMPLAZAR-CON-PROJECT-ID';

// true mientras la URL siga siendo el marcador: la app aún no está
// vinculada con Expo. Ajustes muestra esa línea con este valor.
export const isOtaPending = (): boolean => OTA_UPDATES_URL.includes('REEMPLAZAR');

export type OtaStatus = 'available' | 'none' | 'not-configured';

// ¿Hay una actualización por aire lista? 'not-configured' si EAS
// no está vinculado o la API no está disponible (Expo Go, dev).
export const checkOtaUpdate = async (): Promise<OtaStatus> => {
  if (isOtaPending()) {
    return 'not-configured';
  }
  try {
    const Updates = await import('expo-updates');
    if (!Updates.isEnabled) {
      return 'not-configured';
    }
    const result = await Updates.checkForUpdateAsync();
    return result.isAvailable ? 'available' : 'none';
  } catch {
    return 'not-configured';
  }
};

// Descarga la actualización y reinicia la app para aplicarla.
// Devuelve false si algo falló (entonces no se reinicia nada).
export const downloadAndApplyOtaUpdate = async (): Promise<boolean> => {
  try {
    const Updates = await import('expo-updates');
    if (!Updates.isEnabled) {
      return false;
    }
    await Updates.fetchUpdateAsync();
    await Updates.reloadAsync();
    return true;
  } catch {
    return false;
  }
};
