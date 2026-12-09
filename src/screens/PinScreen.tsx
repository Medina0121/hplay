// Pantalla de PIN del modo niños: entrada de 4 dígitos con
// teclado numérico en pantalla, usable con el control remoto
// (TvPressable por dígito + borrar, con foco visible). Compara con
// getKidsPin() (profiles.ts).
//
// HONESTO: el PIN es una puerta para niños, no un secreto seguro:
// se guarda en texto plano en el dispositivo (ver profiles.ts).
// Solo evita que un niño cambie a un perfil adulto o reproduzca
// algo no familiar por accidente.
//
// Si no hay PIN configurado, no se deja pasar: se dice que un
// adulto lo configure en Ajustes. Al acertar, se ejecuta la acción
// pendiente (pinGate.ts) y se vuelve atrás. Al salir sin acertar,
// la acción pendiente se descarta.

import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { colors, screenPad, spacing } from '../theme';
import { TvPressable } from '../components/TvFocus';
import { getKidsPin } from '../services/profiles';
import { clearPendingPinAction, takePendingPinAction } from '../services/pinGate';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootStackParamList, 'Pin'>;

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

export const PinScreen = ({ route, navigation }: Props): React.JSX.Element => {
  const { label } = route.params;
  const [entered, setEntered] = useState('');
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(true);
  const [hasPin, setHasPin] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getKidsPin().then((pin) => {
      if (!cancelled) {
        setHasPin(pin.length === 4);
        setChecking(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Salir sin acertar descarta la acción pendiente: no queda
  // ejecutándose después.
  useEffect(
    () => (): void => {
      clearPendingPinAction();
    },
    [],
  );

  const pressDigit = (d: string): void => {
    if (entered.length >= 4 || !hasPin) {
      return;
    }
    const next = entered + d;
    setEntered(next);
    setError(false);
    if (next.length === 4) {
      // Comparar al completar los 4 dígitos, sin botón extra.
      getKidsPin().then((pin) => {
        if (next === pin && pin.length === 4) {
          const action = takePendingPinAction();
          navigation.goBack();
          action?.();
        } else {
          setError(true);
          setEntered('');
        }
      });
    }
  };

  const pressDelete = (): void => {
    setEntered(entered.slice(0, -1));
    setError(false);
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>PIN de adulto</Text>
      <Text style={styles.text}>{label}</Text>

      {checking ? (
        <Text style={styles.muted}>Cargando…</Text>
      ) : !hasPin ? (
        <View style={styles.noPinBox}>
          <Text style={styles.noPinText}>
            Pide a un adulto que configure el PIN en Ajustes. Sin PIN no se puede salir del modo
            niños.
          </Text>
          <TvPressable
            style={styles.primaryBtn}
            onPress={() => navigation.navigate('Settings')}
            hasTVPreferredFocus>
            <Text style={styles.primaryLabel}>Ir a Ajustes</Text>
          </TvPressable>
          <TvPressable style={styles.ghostBtn} onPress={() => navigation.goBack()}>
            <Text style={styles.ghostLabel}>Volver</Text>
          </TvPressable>
        </View>
      ) : (
        <>
          <View style={styles.dots}>
            {[0, 1, 2, 3].map((i) => (
              <View
                key={i}
                style={[styles.dot, entered.length > i && styles.dotFilled]}
              />
            ))}
          </View>
          {error ? <Text style={styles.error}>PIN incorrecto, inténtalo de nuevo.</Text> : null}
          <View style={styles.keypad}>
            {DIGITS.map((d, i) => (
              <TvPressable
                key={d}
                style={styles.key}
                onPress={() => pressDigit(d)}
                hasTVPreferredFocus={i === 0}>
                <Text style={styles.keyLabel}>{d}</Text>
              </TvPressable>
            ))}
            <TvPressable style={styles.key} onPress={pressDelete}>
              <Text style={styles.keyLabel}>⌫</Text>
            </TvPressable>
          </View>
          <TvPressable style={styles.ghostBtn} onPress={() => navigation.goBack()}>
            <Text style={styles.ghostLabel}>Cancelar</Text>
          </TvPressable>
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: screenPad,
    paddingTop: spacing.xl,
    alignItems: 'center',
  },
  title: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '900',
  },
  text: {
    color: colors.muted,
    marginTop: 8,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 420,
  },
  muted: {
    color: colors.muted,
    marginTop: spacing.lg,
  },
  noPinBox: {
    marginTop: spacing.xl,
    gap: 12,
    alignItems: 'center',
    maxWidth: 420,
  },
  noPinText: {
    color: colors.text,
    lineHeight: 22,
    textAlign: 'center',
  },
  dots: {
    flexDirection: 'row',
    gap: 14,
    marginTop: spacing.xl,
  },
  dot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.bgSoft,
  },
  dotFilled: {
    backgroundColor: colors.cyan,
    borderColor: colors.cyan,
  },
  error: {
    color: colors.red,
    marginTop: 12,
    fontWeight: '700',
  },
  keypad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
    maxWidth: 320,
    marginTop: spacing.xl,
  },
  key: {
    width: 88,
    minHeight: 64,
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyLabel: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
  },
  primaryBtn: {
    backgroundColor: colors.red,
    borderRadius: 8,
    paddingHorizontal: 22,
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
    paddingHorizontal: 22,
    minHeight: 48,
    justifyContent: 'center',
    marginTop: spacing.lg,
  },
  ghostLabel: {
    color: colors.text,
    fontWeight: '700',
  },
});
