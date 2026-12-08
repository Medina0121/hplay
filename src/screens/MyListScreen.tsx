// Pantalla de Mi Lista: favoritos guardados en el dispositivo.

import React, { useCallback } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { TitleItem } from '../types';
import { colors, screenPad, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { TitleGrid } from '../components/TitleGrid';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export const MyListScreen = (): React.JSX.Element => {
  const navigation = useNavigation<Nav>();
  const { myList } = useApp();

  const items: TitleItem[] = myList.map((entry) => ({
    id: entry.id,
    type: entry.type,
    title: entry.title,
    poster: entry.poster,
    year: entry.year,
    rating: null,
    backdrop: null,
    overview: '',
  }));

  const goToDetail = useCallback(
    (item: TitleItem): void => {
      navigation.navigate('Detail', { type: item.type, id: item.id, title: item.title });
    },
    [navigation],
  );

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.title}>Mi Lista</Text>
      <Text style={styles.subtitle}>
        Tus favoritos, guardados en este dispositivo. Abre la ficha de un título y toca Mi lista para
        agregar o quitar.
      </Text>
      <TitleGrid
        items={items}
        onSelect={goToDetail}
        emptyText="Tu lista está vacía. Abre la ficha de un título y toca Mi lista para agregar."
      />
      <View style={{ height: 24 }} />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  title: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '900',
    paddingHorizontal: screenPad,
    paddingTop: spacing.lg,
  },
  subtitle: {
    color: colors.muted,
    paddingHorizontal: screenPad,
    marginTop: 4,
  },
});
