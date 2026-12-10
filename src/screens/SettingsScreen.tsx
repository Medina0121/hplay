// Pantalla de Ajustes: servicio e idioma predeterminados, borrar
// historial y datos de la app.
//
// v1.4.0, Fase 1: perfiles por persona, PIN del modo niños, modo
// bajo datos y respaldo (exportar/importar). Los ajustes de esta
// pantalla (servidor, idioma, modo bajo datos) son POR PERFIL.
//
// v1.5.0: foco visible en TODA la pantalla para el control remoto
// (TvPressable en cada botón/fila/chip, anillo en los TextInput,
// Switches envueltos en TvPressable) y servidores según el perfil
// activo (en perfil niño no se ofrecen VideoAPI ni VideoApp).
//
// v1.6.0: se quitó la sección "Llave de TMDB": la app ya trae
// llave incluida en la build y la entrada manual ya no debe
// estar aquí. La lectura de una llave manual ya guardada
// (SecureStore) NO se toca: si alguien guardó una, se sigue
// usando en silencio. Nuevas preferencias por perfil: audio
// preferido y calidad preferida. Margen superior con el área
// segura para que los perfiles no queden pegados al techo.
//
// v1.7.0 (Neón cine, solo celular): secciones agrupadas en
// tarjetas (bgSoft, radio 16) con el título en 13 px gris en
// mayúsculas encima; botones primarios en píldora con degradado
// y fantasmas con borde; la sección "Enviar a TV" de TV se
// mantiene (código de 6 dígitos, dispositivos emparejados,
// "Olvidar") y solo se restila con los tokens nuevos.

import React, { useEffect, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, isTV, screenPad, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { OptionRow } from '../components/WatchControls';
import { TvPressable, tvFocusRing } from '../components/TvFocus';
import { GradientButton } from '../components/MovieCard';
import {
  forgetPairedDevice,
  getTvReceiverState,
  regeneratePairCode,
  subscribeTvReceiverState,
} from '../services/tvReceiver';
import type { TvReceiverState } from '../services/tvReceiver';
import { LANGS, servicesForProfile } from '../services/players';
import { requestUpdateCheck } from '../services/updates';
import { isOtaPending } from '../services/ota';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  PROFILE_COLORS,
  PROFILE_EMOJIS,
  getKidsPin,
  isValidPin,
  setKidsPin,
} from '../services/profiles';
import { needsPinToSwitchProfile, setPendingPinAction } from '../services/pinGate';
import { exportBackup, importBackup } from '../services/backup';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export const SettingsScreen = (): React.JSX.Element => {
  const navigation = useNavigation<Nav>();
  const {
    settings,
    updateSettings,
    clearHistory,
    notice,
    setNotice,
    profiles,
    activeProfile,
    switchProfile,
    createProfile,
    deleteProfile,
    reloadState,
  } = useApp();
  // Margen superior con el área segura (v1.6.0): en celular la
  // sección de perfiles quedaba pegada al techo y costaba
  // pulsarla. El encabezado del stack ya está encima; esto añade
  // el inset del dispositivo + un margen.
  const insets = useSafeAreaInsets();

  // Campo de texto con el foco (TV): el anillo cian se ve al
  // recibirlo. Un solo estado basta: solo un campo tiene foco.
  const [focusedField, setFocusedField] = useState<'name' | 'pin' | null>(null);

  // ---- Nuevo perfil (formulario) ----
  const [newName, setNewName] = useState('');
  const [newEmoji, setNewEmoji] = useState(PROFILE_EMOJIS[0]);
  const [newColor, setNewColor] = useState(PROFILE_COLORS[0]);
  const [newIsKid, setNewIsKid] = useState(false);

  // ---- PIN del modo niños ----
  const [pinInput, setPinInput] = useState('');
  const [hasPin, setHasPin] = useState(false);
  useEffect(() => {
    getKidsPin().then((pin) => setHasPin(pin.length === 4));
  }, []);

  // ---- Enviar a TV (v1.7.0, Ola 2A): solo en TV ----
  // Estado del receptor (código, IP, dispositivos emparejados):
  // valor inicial perezoso (sin setState en efecto) y luego se
  // actualiza por suscripción cuando cambia (nuevo
  // emparejamiento, código nuevo, olvido de un dispositivo).
  const [tvState, setTvState] = useState<TvReceiverState | null>(() =>
    isTV ? getTvReceiverState() : null,
  );
  useEffect(() => {
    if (!isTV) {
      return;
    }
    return subscribeTvReceiverState(setTvState);
  }, []);

  const saveNewProfile = async (): Promise<void> => {
    const name = newName.trim();
    if (!name) {
      setNotice('Ponle un nombre al perfil.');
      return;
    }
    await createProfile({ name, emoji: newEmoji, color: newColor, isKid: newIsKid });
    setNewName('');
    setNewEmoji(PROFILE_EMOJIS[0]);
    setNewColor(PROFILE_COLORS[0]);
    setNewIsKid(false);
    setNotice('Perfil "' + name + '" creado.');
  };

  // Cambiar de perfil niño a adulto exige PIN (Fase 3). Entre
  // adultos o de adulto a niño, cambio directo.
  const handleProfilePress = (profileId: string): void => {
    const target = profiles.find((p) => p.id === profileId);
    if (!target) {
      return;
    }
    if (needsPinToSwitchProfile(activeProfile?.isKid ?? false, target.isKid)) {
      setPendingPinAction(() => {
        void switchProfile(profileId);
      });
      navigation.navigate('Pin', {
        label:
          'Para cambiar al perfil de ' +
          target.name +
          ', un adulto debe escribir el PIN.',
      });
      return;
    }
    void switchProfile(profileId);
  };

  const confirmDeleteProfile = (id: string, name: string): void => {
    Alert.alert(
      'Borrar perfil',
      'Se borrará el perfil "' + name + '" con su historial, su Mi Lista y sus ajustes. ¿Seguro?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar',
          style: 'destructive',
          onPress: async () => {
            const error = await deleteProfile(id);
            setNotice(error || 'Perfil "' + name + '" borrado.');
          },
        },
      ],
    );
  };

  const savePin = async (): Promise<void> => {
    if (!isValidPin(pinInput)) {
      setNotice('El PIN debe tener 4 dígitos.');
      return;
    }
    await setKidsPin(pinInput);
    setPinInput('');
    setHasPin(true);
    setNotice('PIN guardado.');
  };

  const removePin = async (): Promise<void> => {
    await setKidsPin('');
    setHasPin(false);
    setNotice('PIN borrado. Sin PIN no se puede usar el modo niños.');
  };

  const doExport = async (): Promise<void> => {
    setNotice('');
    try {
      const fileName = await exportBackup();
      setNotice('Respaldo listo para compartir: ' + fileName);
    } catch (e: any) {
      setNotice('No se pudo exportar el respaldo: ' + (e?.message || 'error desconocido'));
    }
  };

  const doImport = async (): Promise<void> => {
    setNotice('');
    try {
      const result = await importBackup();
      await reloadState();
      setNotice(
        'Respaldo importado: ' + result.profiles + (result.profiles === 1 ? ' perfil.' : ' perfiles.'),
      );
    } catch (e: any) {
      setNotice('No se pudo importar: ' + (e?.message || 'error desconocido'));
    }
  };

  return (
    <ScrollView
      style={[styles.container, { paddingTop: screenPad + insets.top }]}
      contentContainerStyle={styles.content}>
      <Text style={styles.title}>Ajustes</Text>

      <Text style={styles.sectionTitle}>Perfiles</Text>
      <View style={styles.card}>
        <Text style={styles.text}>
          Cada persona tiene su propio historial, Mi Lista y ajustes. Toca un perfil para activarlo.
        </Text>
        {profiles.map((p, index) => {
          const isActive = activeProfile?.id === p.id;
          const isLast = index === profiles.length - 1;
          return (
            <View
              key={p.id}
              style={[styles.cardRow, isLast && styles.cardRowLast]}>
              <TvPressable
                style={styles.profileMain}
                onPress={() => handleProfilePress(p.id)}
                hasTVPreferredFocus={index === 0}>
                <Text style={styles.profileEmoji}>{p.emoji}</Text>
                <View style={styles.profileInfo}>
                  <View style={styles.profileNameRow}>
                    <Text style={styles.profileName} numberOfLines={1}>
                      {p.name}
                      {p.isKid ? ' · Niño' : ''}
                    </Text>
                    {isActive ? (
                      <View style={styles.activePill}>
                        <Text style={styles.activePillText}>Activo</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.profileSub}>
                    {isActive ? 'Perfil en uso' : 'Toca para cambiar a este perfil'}
                  </Text>
                </View>
                <View style={[styles.colorDot, { backgroundColor: p.color }]} />
              </TvPressable>
              {!isActive ? (
                <TvPressable
                  style={styles.deleteBtn}
                  onPress={() => confirmDeleteProfile(p.id, p.name)}>
                  <Text style={styles.deleteLabel}>Borrar</Text>
                </TvPressable>
              ) : null}
            </View>
          );
        })}

        <Text style={styles.subTitle}>Nuevo perfil</Text>
        <TextInput
          style={[styles.input, tvFocusRing(focusedField === 'name')]}
          value={newName}
          onChangeText={setNewName}
          placeholder="Nombre del perfil"
          placeholderTextColor={colors.muted}
          autoCapitalize="words"
          hasTVPreferredFocus={profiles.length === 0}
          onFocus={() => setFocusedField('name')}
          onBlur={() => setFocusedField(null)}
        />
        <Text style={styles.label}>Emoji:</Text>
        <View style={styles.chipRow}>
          {PROFILE_EMOJIS.map((e) => (
            <TvPressable
              key={e}
              style={[styles.emojiChip, newEmoji === e && styles.chipSelected]}
              onPress={() => setNewEmoji(e)}>
              <Text style={styles.emojiText}>{e}</Text>
            </TvPressable>
          ))}
        </View>
        <Text style={styles.label}>Color:</Text>
        <View style={styles.chipRow}>
          {PROFILE_COLORS.map((c) => (
            <TvPressable
              key={c}
              style={[styles.colorChip, { backgroundColor: c }, newColor === c && styles.chipSelected]}
              onPress={() => setNewColor(c)}>
              {/* Chip de color sin texto: el círculo es el contenido. */}
              {null}
            </TvPressable>
          ))}
        </View>
        {/* El Switch no se pulsa bien con el mando: el TvPressable
        recibe el foco y el OK, y el Switch queda solo como
        indicador (pointerEvents="none"). */}
        <TvPressable style={styles.switchRow} onPress={() => setNewIsKid((v) => !v)}>
          <Text style={styles.switchLabel}>Es perfil de niño</Text>
          <Switch
            value={newIsKid}
            pointerEvents="none"
            trackColor={{ false: colors.border, true: colors.red }}
            thumbColor={colors.white}
          />
        </TvPressable>
        <View style={styles.btnWrap}>
          <GradientButton label="Crear perfil" onPress={saveNewProfile} />
        </View>
      </View>

      <Text style={styles.sectionTitle}>PIN para modo niños</Text>
      <View style={styles.card}>
        {/* HONESTO: el PIN es una puerta para niños, no un secreto
        seguro. Se guarda en texto plano en el dispositivo: evita que
        un niño salga del modo niños por accidente, no que un adulto
        lo haga a propósito. */}
        <Text style={styles.text}>
          {hasPin
            ? 'Hay un PIN guardado. Pon uno nuevo de 4 dígitos para cambiarlo.'
            : 'Sin PIN: configúralo para usar el modo niños.'}
        </Text>
        <TextInput
          style={[styles.input, tvFocusRing(focusedField === 'pin')]}
          value={pinInput}
          onChangeText={(t) => setPinInput(t.replace(/[^0-9]/g, '').slice(0, 4))}
          placeholder="PIN de 4 dígitos"
          placeholderTextColor={colors.muted}
          keyboardType="number-pad"
          secureTextEntry
          maxLength={4}
          onFocus={() => setFocusedField('pin')}
          onBlur={() => setFocusedField(null)}
        />
        <View style={styles.row}>
          <View style={styles.btnGrow}>
            <GradientButton
              label={hasPin ? 'Cambiar PIN' : 'Guardar PIN'}
              onPress={savePin}
            />
          </View>
          {hasPin ? (
            <TvPressable style={styles.ghostBtn} onPress={removePin}>
              <Text style={styles.ghostLabel}>Borrar PIN</Text>
            </TvPressable>
          ) : null}
        </View>
      </View>

      {/* v1.6.0: la sección "Llave de TMDB" se quitó: la app ya
          trae llave incluida en la build. La lectura de una llave
          manual ya guardada sigue en storage.ts/tmdb.ts y no se
          toca: si alguien guardó una, se sigue usando en
          silencio. */}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      <Text style={styles.sectionTitle}>Actualizaciones</Text>
      <View style={styles.card}>
        <Text style={styles.text}>
          La app avisa sola cuando hay una versión nueva. También puedes buscarla ahora: se descarga
          e instala sin salir de la app.
        </Text>
        {/* EAS Update (Fase 3): mientras la URL de app.json siga
        siendo el marcador, las actualizaciones por aire no están
        vinculadas. Ver README, "Actualizaciones por aire". */}
        <Text style={styles.text}>
          {isOtaPending()
            ? 'Actualizaciones por aire: pendiente de vincular con Expo. Sigue los pasos del README para activarlas.'
            : 'Actualizaciones por aire: vinculadas con Expo.'}
        </Text>
        <TvPressable
          style={styles.ghostBtn}
          onPress={() => {
            setNotice('');
            requestUpdateCheck();
          }}>
          <Text style={styles.ghostLabel}>Buscar actualizaciones</Text>
        </TvPressable>
      </View>

      <Text style={styles.sectionTitle}>Reproductor predeterminado</Text>
      <View style={styles.card}>
        <OptionRow
          label="Servidor:"
          options={servicesForProfile(activeProfile?.isKid ?? false).map((s) => ({
            value: s.id,
            label: s.shortLabel,
          }))}
          selected={settings.service}
          onSelect={(v) => updateSettings({ service: String(v) })}
        />
        {/* Audio y calidad preferidos (v1.6.0, por perfil): el audio
            se aplica donde se puede (MovieMaster con su parámetro
            lang; VidRift con la pista en español por postMessage);
            VideoAPI, VideoApp y UnLimPlay no tienen parámetro
            documentado y usan su menú interno. La calidad 720p
            solo la acepta VidRift por postMessage; los demás usan
            su calidad adaptativa o su menú interno. */}
        <OptionRow
          label="Audio preferido:"
          options={LANGS.map((l) => ({ value: l.value, label: l.label }))}
          selected={settings.audioPref || settings.lang}
          onSelect={(v) => updateSettings({ audioPref: String(v) })}
        />
        <OptionRow
          label="Calidad preferida:"
          options={[
            { value: '720p', label: '720p' },
            { value: 'auto', label: 'Automática' },
          ]}
          selected={settings.qualityPref || '720p'}
          onSelect={(v) => updateSettings({ qualityPref: String(v) })}
        />
        <Text style={styles.text}>
          Si usas un DNS anti-anuncios en el celular, UnLimPlay puede no reproducir: es el único
          servidor que impide tener activo el DNS o un bloqueador. Los demás servidores siguen
          funcionando con el DNS activo.
        </Text>
        <TvPressable
          style={styles.switchRow}
          onPress={() => updateSettings({ lowData: !settings.lowData })}>
          <View style={styles.switchTextWrap}>
            <Text style={styles.switchLabel}>Modo bajo datos</Text>
            <Text style={styles.switchHint}>
              Pósters más pequeños (w185), sin precargas extra y sin autoplay de tráilers en el
              héroe de TV.
            </Text>
          </View>
          <Switch
            value={settings.lowData}
            pointerEvents="none"
            trackColor={{ false: colors.border, true: colors.red }}
            thumbColor={colors.white}
          />
        </TvPressable>
      </View>

      <Text style={styles.sectionTitle}>Datos</Text>
      <View style={styles.card}>
        <TvPressable
          style={styles.ghostBtn}
          onPress={async () => {
            await clearHistory();
            setNotice('Historial borrado.');
          }}>
          <Text style={styles.ghostLabel}>Borrar historial</Text>
        </TvPressable>
      </View>

      <Text style={styles.sectionTitle}>Respaldo</Text>
      <View style={styles.card}>
        <Text style={styles.text}>
          Exporta todos los perfiles, su historial, Mi Lista y ajustes en un archivo JSON para
          guardarlo o pasarlo a otro dispositivo. Al importar se reemplazan los datos guardados.
        </Text>
        <View style={styles.row}>
          <View style={styles.btnGrow}>
            <GradientButton label="Exportar respaldo" onPress={doExport} />
          </View>
          <TvPressable style={styles.ghostBtn} onPress={doImport}>
            <Text style={styles.ghostLabel}>Importar respaldo</Text>
          </TvPressable>
        </View>
      </View>

      {/* Enviar a TV (v1.7.0, Ola 2A): solo en TV. El celular
          manda a reproducir a esta TV por el WiFi local. La TV
          recibe solo mientras H!Play está abierto (v1). */}
      {isTV && tvState ? (
        <>
          <Text style={styles.sectionTitle}>Enviar a TV</Text>
          <View style={styles.card}>
            <Text style={styles.text}>
              {tvState.running
                ? 'Esta TV está lista para recibir videos del celular. En el celular, toca "Enviar a TV" en la ficha o en el reproductor. El celular y la TV deben estar en el mismo WiFi.'
                : 'El receptor no arrancó. Reinicia la app: al abrir H!Play se levanta solo.'}
            </Text>
            <Text style={styles.label}>Nombre de esta TV:</Text>
            <Text style={styles.tvValue}>{tvState.name}</Text>
            <Text style={styles.label}>IP de esta TV (para el envío manual):</Text>
            <Text style={styles.tvValue}>{tvState.ip || 'No detectada todavía'}</Text>
            <Text style={styles.label}>Código de emparejamiento:</Text>
            <Text style={styles.tvCode}>{tvState.pairCode}</Text>
            <Text style={styles.text}>
              El celular lo escribe una sola vez, la primera vez que manda a esta TV.
            </Text>
            <View style={styles.row}>
              <TvPressable
                style={styles.ghostBtn}
                onPress={() => {
                  regeneratePairCode();
                  setNotice('Código nuevo generado.');
                }}>
                <Text style={styles.ghostLabel}>Generar código nuevo</Text>
              </TvPressable>
            </View>
            <Text style={styles.subTitle}>Dispositivos emparejados</Text>
            {tvState.pairedDevices.length === 0 ? (
              <Text style={styles.text}>Ningún celular emparejado todavía.</Text>
            ) : (
              tvState.pairedDevices.map((d, index) => (
                <View
                  key={d.id}
                  style={[
                    styles.cardRow,
                    index === tvState.pairedDevices.length - 1 && styles.cardRowLast,
                  ]}>
                  <View style={styles.profileInfo}>
                    <Text style={styles.profileName}>{d.name}</Text>
                    <Text style={styles.profileSub}>
                      Emparejado el {new Date(d.pairedAt).toLocaleDateString('es-MX')}
                    </Text>
                  </View>
                  <TvPressable
                    style={styles.deleteBtn}
                    onPress={async () => {
                      await forgetPairedDevice(d.id);
                      setNotice('Se olvidó "' + d.name + '".');
                    }}>
                    <Text style={styles.deleteLabel}>Olvidar</Text>
                  </TvPressable>
                </View>
              ))
            )}
          </View>
        </>
      ) : null}

      <Text style={styles.sectionTitle}>Acerca de H!Play</Text>
      <View style={styles.card}>
        <Text style={styles.text}>
          App personal para ver películas y series. Catálogo e imágenes de TMDB. Reproductores:
          MovieMaster (predeterminado, latino), UnLimPlay (respaldo), VideoAPI (respaldo, puede
          mostrar anuncios emergentes), VideoApp (respaldo, puede mostrar anuncios emergentes) y
          VidRift (respaldo, subtitulado, con audio en español en muchos títulos).
        </Text>
        <Text style={styles.text}>
          El video se ve dentro de esta app; si un servidor va lento o se traba, el modo Auto
          cambia solo al siguiente, o elígelo desde el reproductor. Si un servidor no carga,
          cambia al siguiente desde el reproductor.
        </Text>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: screenPad,
  },
  // Contenido con aire arriba (v1.6.0): la primera sección
  // (Perfiles) quedaba pegada al techo en celular. El padding
  // superior viene del style del ScrollView (screenPad + inset).
  content: {
    paddingBottom: 32,
  },
  title: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '900',
  },
  // Título de sección (Neón cine): 13 px gris en mayúsculas
  // encima de cada tarjeta.
  sectionTitle: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: spacing.xl,
  },
  subTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
    marginTop: spacing.lg,
  },
  label: {
    color: colors.text,
    fontWeight: '700',
    marginTop: spacing.md,
  },
  text: {
    color: colors.muted,
    marginTop: 6,
    lineHeight: 20,
  },
  input: {
    backgroundColor: colors.black,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 48,
    fontSize: 15,
    marginTop: 12,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 12,
    alignItems: 'center',
  },
  // Tarjeta de sección (Neón cine).
  card: {
    backgroundColor: colors.bgSoft,
    borderRadius: 16,
    padding: 16,
    marginTop: 8,
  },
  // Fila dentro de una tarjeta: sin fondo propio, separada por
  // una línea (salvo la última).
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  cardRowLast: {
    borderBottomWidth: 0,
  },
  // El GradientButton llena el ancho disponible dentro de una
  // fila (su flex:1 ya lo estira; este envoltorio le da el
  // ancho en filas con más de un botón).
  btnGrow: {
    flex: 1,
  },
  btnWrap: {
    marginTop: 12,
  },
  ghostBtn: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 16,
    minHeight: 48,
    justifyContent: 'center',
  },
  ghostLabel: {
    color: colors.text,
    fontWeight: '700',
  },
  notice: {
    backgroundColor: '#2a2a10',
    borderWidth: 1,
    borderColor: '#6b6b1e',
    borderRadius: 8,
    padding: 12,
    marginTop: 12,
    color: colors.text,
  },
  profileMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  profileEmoji: {
    fontSize: 26,
  },
  profileInfo: {
    flex: 1,
  },
  profileNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  profileName: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 16,
    flexShrink: 1,
  },
  // Píldora "Activo" en cian (Neón cine).
  activePill: {
    backgroundColor: colors.cyan,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  activePillText: {
    color: colors.black,
    fontSize: 11,
    fontWeight: '800',
  },
  profileSub: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 2,
  },
  colorDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  deleteBtn: {
    borderWidth: 1,
    borderColor: colors.red,
    backgroundColor: 'rgba(229,9,20,0.12)',
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 40,
    justifyContent: 'center',
  },
  deleteLabel: {
    color: colors.red,
    fontWeight: '700',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  emojiChip: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiText: {
    fontSize: 22,
  },
  colorChip: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSelected: {
    borderColor: colors.cyan,
    borderWidth: 3,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: spacing.md,
  },
  switchTextWrap: {
    flex: 1,
  },
  switchLabel: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 16,
  },
  switchHint: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  // Enviar a TV (v1.7.0): código grande y legible desde lejos.
  tvValue: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 16,
    marginTop: 6,
  },
  tvCode: {
    color: colors.cyan,
    fontWeight: '900',
    fontSize: 34,
    letterSpacing: 8,
    marginTop: 6,
  },
});
