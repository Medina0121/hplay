// Botón "Enviar a TV" (v1.7.0, Ola 2A): manda el título que
// se está viendo a la TV por WiFi local. Solo existe en el
// celular: en TV devuelve null (no tiene sentido mandarse a
// sí misma). El flujo completo (descubrir → elegir TV →
// código → enviar) vive en PairTvScreen; este botón solo
// navega hasta allí con los datos del título.

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { TitleItem } from '../types';
import { colors, isTV } from '../theme';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

interface SendToTvButtonProps {
  item: TitleItem;
  season: number;
  episode: number;
  service: string;
  lang: string;
  resumePosition?: number;
  // 'ghost': botón de fila, como los de la ficha. 'floating':
  // píldora flotante sobre el video (reproductor).
  variant?: 'ghost' | 'floating';
}

export const SendToTvButton = ({
  item,
  season,
  episode,
  service,
  lang,
  resumePosition = 0,
  variant = 'ghost',
}: SendToTvButtonProps): React.JSX.Element | null => {
  const navigation = useNavigation<Nav>();
  if (isTV) {
    return null;
  }
  const goToPair = (): void => {
    navigation.navigate('PairTv', {
      item,
      season,
      episode,
      service,
      lang,
      resumePosition,
    });
  };
  if (variant === 'floating') {
    return (
      <Pressable style={styles.floating} onPress={goToPair} accessibilityLabel="Enviar a TV">
        <View style={styles.btnContent}>
          <Ionicons name="tv" size={18} color={colors.white} />
          <Text style={styles.floatingLabel}>Enviar a TV</Text>
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable style={styles.ghostBtn} onPress={goToPair} accessibilityLabel="Enviar a TV">
      <View style={styles.btnContent}>
        <Ionicons name="tv" size={18} color={colors.text} />
        <Text style={styles.ghostLabel}>Enviar a TV</Text>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  btnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ghostBtn: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 18,
    minHeight: 52,
    justifyContent: 'center',
  },
  ghostLabel: {
    color: colors.text,
    fontWeight: '700',
  },
  floating: {
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 14,
    minHeight: 40,
    justifyContent: 'center',
  },
  floatingLabel: {
    color: colors.white,
    fontWeight: '700',
  },
});
