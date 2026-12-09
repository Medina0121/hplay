// Aviso de actualización dentro de la app: al arrancar consulta el
// último release de GitHub y, si hay una versión mayor, abre un
// modal para actualizar sin salir a GitHub ni desinstalar. La
// descarga va con progreso y la instalación abre el instalador del
// sistema con el APK descargado.
//
// EAS Update (v1.4.0, Fase 3): ANTES que el aviso de GitHub se
// comprueba si hay una actualización por aire lista. Si la hay, el
// modal ofrece "Descargar y reiniciar" (fetchUpdateAsync +
// reloadAsync). Si EAS no está vinculado, checkOtaUpdate devuelve
// 'not-configured' y se sigue con el aviso de GitHub de siempre,
// sin errores ni cambios visibles. La comprobación de APK de GitHub
// NO se toca.
//
// En Expo Go (__DEV__) no hace nada: la versión instalada sería la
// de Expo Go y el instalador no existe ahí. Los módulos nativos
// (expo-application, expo-intent-launcher) se importan dinámicos con
// try/catch para que su ausencia no tumbe la app.

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { colors, pct, spacing } from '../theme';
import {
  checkForUpdate,
  onUpdateCheckRequested,
  type UpdateInfo,
} from '../services/updates';
import { checkOtaUpdate, downloadAndApplyOtaUpdate } from '../services/ota';

type ModalMode = 'update' | 'up-to-date' | 'error' | 'ota' | null;

export const UpdateChecker = (): React.JSX.Element | null => {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [mode, setMode] = useState<ModalMode>(null);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [otaBusy, setOtaBusy] = useState(false);

  // ¿Hay una actualización por aire lista? true solo si EAS está
  // vinculado y hay update. Cualquier fallo es silencio: se sigue
  // con el aviso de GitHub.
  const checkOtaFirst = useCallback(async (): Promise<boolean> => {
    try {
      if ((await checkOtaUpdate()) === 'available') {
        setError('');
        setMode('ota');
        return true;
      }
    } catch {
      // EAS no disponible: se sigue con GitHub.
    }
    return false;
  }, []);

  const runCheck = useCallback(async (manual: boolean): Promise<void> => {
    if (await checkOtaFirst()) {
      return;
    }
    const result = await checkForUpdate();
    if (result.status === 'available') {
      setUpdate(result.info);
      setError('');
      setMode('update');
      return;
    }
    // Automática: sin red o ya al día, silencio total. Manual: se
    // le dice al usuario qué pasó.
    if (manual) {
      setMode(result.status === 'up-to-date' ? 'up-to-date' : 'error');
    }
  }, [checkOtaFirst]);

  useEffect(() => {
    if (__DEV__ || Platform.OS !== 'android') {
      return undefined;
    }
    // Revisión automática al arrancar: definida dentro del efecto
    // para no disparar el lint de setState en efectos (el trabajo
    // asíncrono vive aquí, no en un callback del componente).
    const autoCheck = async (): Promise<void> => {
      if (await checkOtaFirst()) {
        return;
      }
      const result = await checkForUpdate();
      if (result.status === 'available') {
        setUpdate(result.info);
        setError('');
        setMode('update');
      }
    };
    autoCheck();
    return onUpdateCheckRequested(() => runCheck(true));
  }, [runCheck, checkOtaFirst]);

  const close = useCallback((): void => {
    if (downloading || otaBusy) {
      return;
    }
    setMode(null);
    setError('');
    setProgress(0);
  }, [downloading, otaBusy]);

  // Descarga la actualización por aire y reinicia la app para
  // aplicarla. Si falla, se muestra el error en el mismo modal.
  const downloadOta = useCallback(async (): Promise<void> => {
    if (otaBusy) {
      return;
    }
    setOtaBusy(true);
    setError('');
    const ok = await downloadAndApplyOtaUpdate();
    if (!ok) {
      setOtaBusy(false);
      setError('No se pudo descargar la actualización. Inténtalo de nuevo más tarde.');
    }
    // Si ok, reloadAsync ya reinició la app: no hay nada más que hacer.
  }, [otaBusy]);

  const downloadAndInstall = useCallback(async (): Promise<void> => {
    if (!update || downloading) {
      return;
    }
    setDownloading(true);
    setProgress(0);
    setError('');
    try {
      const dir = FileSystem.documentDirectory;
      if (!dir) {
        throw new Error('Sin carpeta para descargar el APK.');
      }
      const fileUri = dir + update.apkName;
      const task = FileSystem.createDownloadResumable(update.apkUrl, fileUri, {}, (p) => {
        if (p.totalBytesExpectedToWrite > 0) {
          setProgress(p.totalBytesWritten / p.totalBytesExpectedToWrite);
        }
      });
      const result = await task.downloadAsync();
      if (!result || result.status !== 200) {
        throw new Error('La descarga falló (HTTP ' + (result?.status || '?') + ').');
      }
      const contentUri = await FileSystem.getContentUriAsync(result.uri);
      const IntentLauncher = await import('expo-intent-launcher');
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
        data: contentUri,
        flags: 1,
        type: 'application/vnd.android.package-archive',
      });
      // El instalador del sistema toma el control: se cierra el modal
      // y la app queda esperando la instalación.
      setDownloading(false);
      setMode(null);
    } catch (e: any) {
      setDownloading(false);
      setError(e?.message || 'No se pudo instalar la actualización.');
    }
  }, [update, downloading]);

  if (mode === null) {
    return null;
  }

  const percent = Math.round(progress * 100);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          {mode === 'ota' ? (
            <>
              <Text style={styles.title}>Hay una actualización lista</Text>
              <Text style={styles.text}>
                Hay una actualización por aire lista. Se descarga y la app se reinicia para
                aplicarla.
              </Text>
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <View style={styles.actions}>
                <Pressable
                  style={[styles.primaryBtn, otaBusy && styles.disabledBtn]}
                  onPress={downloadOta}
                  disabled={otaBusy}>
                  {otaBusy ? (
                    <ActivityIndicator color={colors.white} />
                  ) : (
                    <Text style={styles.primaryLabel}>
                      {error ? 'Reintentar' : 'Descargar y reiniciar'}
                    </Text>
                  )}
                </Pressable>
                <Pressable style={styles.ghostBtn} onPress={close} disabled={otaBusy}>
                  <Text style={styles.ghostLabel}>Más tarde</Text>
                </Pressable>
              </View>
            </>
          ) : null}
          {mode === 'update' && update ? (
            <>
              <Text style={styles.title}>Hay una actualización</Text>
              <Text style={styles.text}>
                Versión {update.version} disponible. Se descarga e instala sin desinstalar la app.
              </Text>
              {downloading ? (
                <View style={styles.progressWrap}>
                  <View style={styles.progressBar}>
                    <View style={[styles.progressFill, { width: pct(percent) }]} />
                  </View>
                  <Text style={styles.progressText}>Descargando… {percent}%</Text>
                </View>
              ) : null}
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <View style={styles.actions}>
                <Pressable
                  style={[styles.primaryBtn, downloading && styles.disabledBtn]}
                  onPress={downloadAndInstall}
                  disabled={downloading}>
                  {downloading ? (
                    <ActivityIndicator color={colors.white} />
                  ) : (
                    <Text style={styles.primaryLabel}>
                      {error ? 'Reintentar' : 'Actualizar'}
                    </Text>
                  )}
                </Pressable>
                <Pressable style={styles.ghostBtn} onPress={close} disabled={downloading}>
                  <Text style={styles.ghostLabel}>Más tarde</Text>
                </Pressable>
              </View>
            </>
          ) : null}
          {mode === 'up-to-date' ? (
            <>
              <Text style={styles.title}>Ya tienes la última versión</Text>
              <Text style={styles.text}>No hay actualizaciones por ahora.</Text>
              <View style={styles.actions}>
                <Pressable style={styles.primaryBtn} onPress={close}>
                  <Text style={styles.primaryLabel}>Cerrar</Text>
                </Pressable>
              </View>
            </>
          ) : null}
          {mode === 'error' ? (
            <>
              <Text style={styles.title}>No se pudo consultar</Text>
              <Text style={styles.text}>
                Revisa tu conexión a internet e inténtalo de nuevo más tarde.
              </Text>
              <View style={styles.actions}>
                <Pressable style={styles.primaryBtn} onPress={close}>
                  <Text style={styles.primaryLabel}>Cerrar</Text>
                </Pressable>
              </View>
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.lg,
    width: '100%',
    maxWidth: 420,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
  },
  text: {
    color: colors.muted,
    marginTop: 8,
    lineHeight: 20,
  },
  progressWrap: {
    marginTop: spacing.lg,
  },
  progressBar: {
    height: 6,
    backgroundColor: colors.border,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.red,
  },
  progressText: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 6,
  },
  error: {
    color: colors.red,
    marginTop: 12,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: spacing.lg,
  },
  primaryBtn: {
    backgroundColor: colors.red,
    borderRadius: 8,
    paddingHorizontal: 20,
    minHeight: 48,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: {
    opacity: 0.6,
  },
  primaryLabel: {
    color: colors.white,
    fontWeight: '800',
  },
  ghostBtn: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 20,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostLabel: {
    color: colors.text,
    fontWeight: '700',
  },
});
