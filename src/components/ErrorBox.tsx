// Caja de error: distingue llave incorrecta (401), sin red y otros
// errores, con Reintentar y acceso a Ajustes. Port de ErrorBox.jsx.

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, spacing } from '../theme';

interface Props {
  title: string;
  message: string;
  kind?: string | null;
  onRetry?: () => void;
  onOpenSettings?: () => void;
}

export const ErrorBox = ({ title, message, kind, onRetry, onOpenSettings }: Props): React.JSX.Element => (
  <View style={styles.box}>
    <Text style={styles.title}>{title}</Text>
    <Text style={styles.message}>{message}</Text>
    {kind === 'auth' ? (
      <Text style={styles.hint}>
        La llave de TMDB incluida en esta versión es incorrecta o venció. El catálogo volverá con
        la próxima versión de la app.
      </Text>
    ) : null}
    {kind === 'network' ? (
      <Text style={styles.hint}>Parece que no hay internet. Revisa la conexión e inténtalo de nuevo.</Text>
    ) : null}
    <View style={styles.actions}>
      {onRetry ? (
        <Pressable style={styles.retryBtn} onPress={onRetry}>
          <Text style={styles.retryLabel}>Reintentar</Text>
        </Pressable>
      ) : null}
      {onOpenSettings ? (
        <Pressable style={styles.ghostBtn} onPress={onOpenSettings}>
          <Text style={styles.ghostLabel}>Abrir Ajustes</Text>
        </Pressable>
      ) : null}
    </View>
  </View>
);

const styles = StyleSheet.create({
  box: {
    backgroundColor: '#2a1215',
    borderWidth: 1,
    borderColor: colors.red,
    borderRadius: 10,
    padding: spacing.lg,
    margin: spacing.lg,
  },
  title: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 16,
  },
  message: {
    color: colors.muted,
    marginTop: 4,
    lineHeight: 20,
  },
  hint: {
    color: colors.text,
    marginTop: 8,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  retryBtn: {
    backgroundColor: colors.red,
    borderRadius: 8,
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: 'center',
  },
  retryLabel: {
    color: colors.white,
    fontWeight: '800',
  },
  ghostBtn: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: 'center',
  },
  ghostLabel: {
    color: colors.text,
    fontWeight: '700',
  },
});
