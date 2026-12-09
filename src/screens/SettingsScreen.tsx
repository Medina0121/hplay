// Pantalla de Ajustes: llave de TMDB (v3 o token v4), servicio e
// idioma predeterminados, borrar historial y datos de la app.
// La llave se guarda en SecureStore y NUNCA en un archivo. Si la
// build trae una llave incluida (variable de entorno), se usa esa
// cuando no hay una manual; la manual siempre manda.

import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, screenPad, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { OptionRow } from '../components/WatchControls';
import { LANGS, SERVICES } from '../services/players';
import { getStoredKey } from '../services/storage';
import { hasEnvKey } from '../services/tmdb';
import { requestUpdateCheck } from '../services/updates';

export const SettingsScreen = (): React.JSX.Element => {
  const { keyReady, settings, saveKey, deleteKey, updateSettings, clearHistory, notice, setNotice } =
    useApp();
  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);

  // Muestra si hay llave guardada, sin revelar su valor. La
  // incluida no cambia en toda la sesión: se lee una vez al crear
  // el estado, no en un efecto.
  const [hasStoredKey, setHasStoredKey] = useState(false);
  const [hasBuiltInKey] = useState(hasEnvKey());
  useEffect(() => {
    getStoredKey().then((k) => setHasStoredKey(Boolean(k)));
  }, [keyReady]);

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

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.title}>Ajustes</Text>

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
        style={styles.input}
        value={keyInput}
        onChangeText={setKeyInput}
        placeholder="Pega aquí tu API key de TMDB (v3) o token v4"
        placeholderTextColor={colors.muted}
        secureTextEntry={!showKey}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <View style={styles.row}>
        <Pressable style={styles.primaryBtn} onPress={save}>
          <Text style={styles.primaryLabel}>Guardar llave</Text>
        </Pressable>
        <Pressable style={styles.ghostBtn} onPress={() => setShowKey((v) => !v)}>
          <Text style={styles.ghostLabel}>{showKey ? 'Ocultar' : 'Mostrar'}</Text>
        </Pressable>
        {hasStoredKey ? (
          <Pressable style={styles.ghostBtn} onPress={remove}>
            <Text style={styles.ghostLabel}>Borrar llave manual</Text>
          </Pressable>
        ) : null}
      </View>
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      <Text style={styles.sectionTitle}>Actualizaciones</Text>
      <Text style={styles.text}>
        La app avisa sola cuando hay una versión nueva. También puedes buscarla ahora: se descarga
        e instala sin salir de la app.
      </Text>
      <Pressable
        style={styles.ghostBtn}
        onPress={() => {
          setNotice('');
          requestUpdateCheck();
        }}>
        <Text style={styles.ghostLabel}>Buscar actualizaciones</Text>
      </Pressable>

      <Text style={styles.sectionTitle}>Reproductor predeterminado</Text>
      <OptionRow
        label="Servidor:"
        options={SERVICES.map((s) => ({ value: s.id, label: s.shortLabel }))}
        selected={settings.service}
        onSelect={(v) => updateSettings({ service: String(v) })}
      />
      <OptionRow
        label="Idioma (MovieMaster):"
        options={LANGS.map((l) => ({ value: l.value, label: l.label }))}
        selected={settings.lang}
        onSelect={(v) => updateSettings({ lang: String(v) })}
      />

      <Text style={styles.sectionTitle}>Datos</Text>
      <Pressable
        style={styles.ghostBtn}
        onPress={async () => {
          await clearHistory();
          setNotice('Historial borrado.');
        }}>
        <Text style={styles.ghostLabel}>Borrar historial</Text>
      </Pressable>

      <Text style={styles.sectionTitle}>Acerca de H!Play</Text>
      <Text style={styles.text}>
        App personal para ver películas y series. Catálogo e imágenes de TMDB. Reproductores:
        MovieMaster (predeterminado, latino), UnLimPlay (respaldo) y VidSrc (respaldo, no
        siempre en latino).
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
});
