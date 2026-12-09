// Pantalla de Ajustes: llave de TMDB (v3 o token v4), servicio e
// idioma predeterminados, borrar historial y datos de la app.
// La llave se guarda en SecureStore y NUNCA en un archivo. Si la
// build trae una llave incluida (variable de entorno), se usa esa
// cuando no hay una manual; la manual siempre manda.
//
// v1.4.0, Fase 1: perfiles por persona, PIN del modo niños, modo
// bajo datos y respaldo (exportar/importar). Los ajustes de esta
// pantalla (servidor, idioma, modo bajo datos) son POR PERFIL.
//
// v1.5.0: foco visible en TODA la pantalla para el control remoto
// (TvPressable en cada botón/fila/chip, anillo en los TextInput,
// Switches envueltos en TvPressable) y servidores según el perfil
// activo (en perfil niño no se ofrecen VideoAPI ni VideoApp).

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
import { colors, screenPad, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { OptionRow } from '../components/WatchControls';
import { TvPressable, tvFocusRing } from '../components/TvFocus';
import { LANGS, servicesForProfile } from '../services/players';
import { getStoredKey } from '../services/storage';
import { hasEnvKey } from '../services/tmdb';
import { requestUpdateCheck } from '../services/updates';
import { isOtaPending } from '../services/ota';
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
    keyReady,
    settings,
    saveKey,
    deleteKey,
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
  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);

  // Campo de texto con el foco (TV): el anillo cian se ve al
  // recibirlo. Un solo estado basta: solo un campo tiene foco.
  const [focusedField, setFocusedField] = useState<'name' | 'pin' | 'key' | null>(null);

  // Muestra si hay llave guardada, sin revelar su valor. La
  // incluida no cambia en toda la sesión: se lee una vez al crear
  // el estado, no en un efecto.
  const [hasStoredKey, setHasStoredKey] = useState(false);
  const [hasBuiltInKey] = useState(hasEnvKey());
  useEffect(() => {
    getStoredKey().then((k) => setHasStoredKey(Boolean(k)));
  }, [keyReady]);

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

  const save = async (): Promise<void> => {
    await saveKey(keyInput);
    setKeyInput('');
    setHasStoredKey(Boolean(keyInput.trim()));
  };

  const remove = async (): Promise<void> => {
    await deleteKey();
    setKeyInput('');
    setHasStoredKey(false);
  };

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
          'Para cambiar al perfil de ' + target.name + ', un adulto debe escribir el PIN.',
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
    <ScrollView style={styles.container}>
      <Text style={styles.title}>Ajustes</Text>

      <Text style={styles.sectionTitle}>Perfiles</Text>
      <Text style={styles.text}>
        Cada persona tiene su propio historial, Mi Lista y ajustes. Toca un perfil para activarlo.
      </Text>
      {profiles.map((p, index) => {
        const isActive = activeProfile?.id === p.id;
        return (
          <View key={p.id} style={[styles.profileRow, isActive && styles.profileRowActive]}>
            <TvPressable
              style={styles.profileMain}
              onPress={() => handleProfilePress(p.id)}
              hasTVPreferredFocus={index === 0}>
              <Text style={styles.profileEmoji}>{p.emoji}</Text>
              <View style={styles.profileInfo}>
                <Text style={styles.profileName}>
                  {p.name}
                  {p.isKid ? ' · Niño' : ''}
                  {isActive ? ' ✓ Activo' : ''}
                </Text>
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
        <Switch value={newIsKid} pointerEvents="none" />
      </TvPressable>
      <TvPressable style={styles.primaryBtn} onPress={saveNewProfile}>
        <Text style={styles.primaryLabel}>Crear perfil</Text>
      </TvPressable>

      <Text style={styles.sectionTitle}>PIN para modo niños</Text>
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
        <TvPressable style={styles.primaryBtn} onPress={savePin}>
          <Text style={styles.primaryLabel}>{hasPin ? 'Cambiar PIN' : 'Guardar PIN'}</Text>
        </TvPressable>
        {hasPin ? (
          <TvPressable style={styles.ghostBtn} onPress={removePin}>
            <Text style={styles.ghostLabel}>Borrar PIN</Text>
          </TvPressable>
        ) : null}
      </View>

      <Text style={styles.sectionTitle}>Llave de TMDB</Text>
      <Text style={styles.text}>
        {hasStoredKey
          ? 'Hay una llave manual guardada en este dispositivo: es la que se usa.'
          : hasBuiltInKey
            ? 'Esta versión trae una llave incluida. Puedes poner una manual si prefieres usar otra.'
            : 'Sin llave, la app muestra un catálogo pequeño de ejemplo.'}{' '}
        Acepta v3 (api_key) o v4 (token Bearer, empieza por eyJ). Consíguela en themoviedb.org →
        Ajustes → API.
      </Text>
      <TextInput
        style={[styles.input, tvFocusRing(focusedField === 'key')]}
        value={keyInput}
        onChangeText={setKeyInput}
        placeholder="Pega aquí tu API key de TMDB (v3) o token v4"
        placeholderTextColor={colors.muted}
        secureTextEntry={!showKey}
        autoCapitalize="none"
        autoCorrect={false}
        onFocus={() => setFocusedField('key')}
        onBlur={() => setFocusedField(null)}
      />
      <View style={styles.row}>
        <TvPressable style={styles.primaryBtn} onPress={save}>
          <Text style={styles.primaryLabel}>Guardar llave</Text>
        </TvPressable>
        <TvPressable style={styles.ghostBtn} onPress={() => setShowKey((v) => !v)}>
          <Text style={styles.ghostLabel}>{showKey ? 'Ocultar' : 'Mostrar'}</Text>
        </TvPressable>
        {hasStoredKey ? (
          <TvPressable style={styles.ghostBtn} onPress={remove}>
            <Text style={styles.ghostLabel}>Borrar llave manual</Text>
          </TvPressable>
        ) : null}
      </View>
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      <Text style={styles.sectionTitle}>Actualizaciones</Text>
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

      <Text style={styles.sectionTitle}>Reproductor predeterminado</Text>
      <OptionRow
        label="Servidor:"
        options={servicesForProfile(activeProfile?.isKid ?? false).map((s) => ({
          value: s.id,
          label: s.shortLabel,
        }))}
        selected={settings.service}
        onSelect={(v) => updateSettings({ service: String(v) })}
      />
      <OptionRow
        label="Idioma (MovieMaster):"
        options={LANGS.map((l) => ({ value: l.value, label: l.label }))}
        selected={settings.lang}
        onSelect={(v) => updateSettings({ lang: String(v) })}
      />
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
        <Switch value={settings.lowData} pointerEvents="none" />
      </TvPressable>

      <Text style={styles.sectionTitle}>Datos</Text>
      <TvPressable
        style={styles.ghostBtn}
        onPress={async () => {
          await clearHistory();
          setNotice('Historial borrado.');
        }}>
        <Text style={styles.ghostLabel}>Borrar historial</Text>
      </TvPressable>

      <Text style={styles.sectionTitle}>Respaldo</Text>
      <Text style={styles.text}>
        Exporta todos los perfiles, su historial, Mi Lista y ajustes en un archivo JSON para
        guardarlo o pasarlo a otro dispositivo. Al importar se reemplazan los datos guardados.
      </Text>
      <View style={styles.row}>
        <TvPressable style={styles.primaryBtn} onPress={doExport}>
          <Text style={styles.primaryLabel}>Exportar respaldo</Text>
        </TvPressable>
        <TvPressable style={styles.ghostBtn} onPress={doImport}>
          <Text style={styles.ghostLabel}>Importar respaldo</Text>
        </TvPressable>
      </View>

      <Text style={styles.sectionTitle}>Acerca de H!Play</Text>
      <Text style={styles.text}>
        App personal para ver películas y series. Catálogo e imágenes de TMDB. Reproductores:
        MovieMaster (predeterminado, latino), UnLimPlay (respaldo), VidSrc (respaldo, no siempre
        en latino), VideoAPI (respaldo, puede mostrar anuncios emergentes) y VideoApp (respaldo,
        puede mostrar anuncios emergentes).
      </Text>
      <Text style={styles.text}>
        El video se ve dentro de esta app; si un servidor va lento o se traba, el modo Auto
        cambia solo al siguiente, o elígelo desde el reproductor. Si un servidor no carga,
        cambia al siguiente desde el reproductor.
      </Text>
      <View style={{ height: 32 }} />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: screenPad,
  },
  title: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '900',
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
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
    borderRadius: 8,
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
  },
  primaryBtn: {
    backgroundColor: colors.red,
    borderRadius: 8,
    paddingHorizontal: 18,
    minHeight: 48,
    justifyContent: 'center',
  },
  primaryLabel: {
    color: colors.white,
    fontWeight: '800',
  },
  ghostBtn: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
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
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 56,
    marginTop: 8,
  },
  profileRowActive: {
    borderColor: colors.cyan,
  },
  profileMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  profileEmoji: {
    fontSize: 22,
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 16,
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
    borderRadius: 8,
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
    backgroundColor: colors.bgSoft,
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
    width: 36,
    height: 36,
    borderRadius: 18,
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
});
