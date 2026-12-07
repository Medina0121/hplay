// Código de acceso: login simple sin cuentas.
// Al arrancar, si el dispositivo ya entró una vez (marca en
// AsyncStorage), pasa directo. Si no, pide un código de 6 dígitos
// que solo Arturo conoce: se compara con la variable de entorno
// EXPO_PUBLIC_ACCESS_CODE, inyectada al compilar desde un secreto
// de GitHub Actions. El código NUNCA vive en el repo ni se guarda
// en el dispositivo. En desarrollo (__DEV__) no se pide, para
// poder probar en Expo Go sin el secreto.

import React, { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing } from '../theme';
import { getUnlocked, setUnlocked } from '../services/storage';

const envCode = (): string => (process.env.EXPO_PUBLIC_ACCESS_CODE || '').trim();

type GateState = 'checking' | 'locked' | 'blocked' | 'open';

export const AccessGate = ({ children }: { children: ReactNode }): React.JSX.Element => {
  const [state, setState] = useState<GateState>('checking');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const init = async (): Promise<void> => {
      if (__DEV__) {
        setState('open');
        return;
      }
      if (!envCode()) {
        setState('blocked');
        return;
      }
      setState((await getUnlocked()) ? 'open' : 'locked');
    };
    init();
  }, []);

  const submit = async (): Promise<void> => {
    const clean = code.trim();
    if (clean && clean === envCode()) {
      await setUnlocked(true);
      setError('');
      setState('open');
      return;
    }
    setError('Código incorrecto. Inténtalo de nuevo.');
  };

  if (state === 'open') {
    return <>{children}</>;
  }

  if (state === 'blocked') {
    return (
      <View style={styles.container}>
        <Text style={styles.logo}>H!Play</Text>
        <Text style={styles.title}>Esta versión no tiene código de acceso configurado</Text>
        <Text style={styles.text}>
          Falta configurar el código de acceso al compilar la app. Pídele a Arturo que lo configure
          y reinstala la versión nueva.
        </Text>
      </View>
    );
  }

  if (state === 'checking') {
    return (
      <View style={styles.container}>
        <ActivityIndicator color={colors.text} size="large" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.logo}>H!Play</Text>
      <Text style={styles.title}>Ingresa el código de acceso</Text>
      <Text style={styles.text}>
        Solo las personas con el código pueden entrar. Si no lo tienes, pídeselo a Arturo.
      </Text>
      <TextInput
        style={styles.input}
        value={code}
        onChangeText={(v) => {
          setCode(v.replace(/[^0-9]/g, '').slice(0, 6));
          setError('');
        }}
        placeholder="••••••"
        placeholderTextColor={colors.muted}
        keyboardType="number-pad"
        returnKeyType="done"
        maxLength={6}
        autoCapitalize="none"
        autoCorrect={false}
        onSubmitEditing={submit}
      />
      {error ? (
        <View style={styles.errorRow}>
          <Ionicons name="warning" size={16} color={colors.red} />
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : null}
      <Pressable style={styles.enterBtn} onPress={submit}>
        <Text style={styles.enterLabel}>Entrar</Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  logo: {
    color: colors.text,
    fontSize: 36,
    fontWeight: '900',
    marginBottom: spacing.xl,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  text: {
    color: colors.muted,
    marginTop: 8,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 420,
  },
  input: {
    backgroundColor: colors.black,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 16,
    minHeight: 64,
    width: '100%',
    maxWidth: 320,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 10,
    textAlign: 'center',
    marginTop: spacing.xl,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
  },
  error: {
    color: colors.red,
    fontWeight: '700',
  },
  enterBtn: {
    backgroundColor: colors.red,
    borderRadius: 10,
    paddingHorizontal: 32,
    minHeight: 56,
    minWidth: 200,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xl,
  },
  enterLabel: {
    color: colors.white,
    fontWeight: '800',
    fontSize: 18,
  },
});
