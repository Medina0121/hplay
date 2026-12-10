// Pantalla de Mi Lista: favoritos guardados en el dispositivo.
//
// Quick win 1: la pantalla ES una FlatList virtualizada con 3
// columnas (la cuadrícula es el cuerpo de la lista, no una lista
// anidada dentro de un ScrollView): una lista larga ya no monta
// todas sus tarjetas a la vez.

import React, { useCallback, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { TitleItem } from '../types';
import { cardGap, colors, gradientColors, screenPad, sizes, spacing } from '../theme';
import { useApp } from '../state/AppProvider';
import { GradientButton, MovieCard } from '../components/MovieCard';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const NUM_COLUMNS = 3;
const GRID_GAP = cardGap;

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

  // Ancho real de la pantalla para repartirlo entre las 3
  // columnas (misma fórmula que TitleGrid).
  const [listWidth, setListWidth] = useState(0);
  const cardWidth = Math.min(
    sizes.cardWidth,
    listWidth > 0
      ? Math.floor((listWidth - screenPad * 2 - (NUM_COLUMNS - 1) * GRID_GAP) / NUM_COLUMNS)
      : sizes.cardWidth,
  );

  const goToDetail = useCallback(
    (item: TitleItem): void => {
      navigation.navigate('Detail', { type: item.type, id: item.id, title: item.title });
    },
    [navigation],
  );

  return (
    <View style={styles.container} onLayout={(e) => setListWidth(e.nativeEvent.layout.width)}>
      <FlatList
        data={items}
        numColumns={NUM_COLUMNS}
        removeClippedSubviews
        maxToRenderPerBatch={8}
        windowSize={7}
        initialNumToRender={9}
        keyExtractor={(it) => it.type + '-' + it.id}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <>
            <Text style={styles.title}>Mi Lista</Text>
            <Text style={styles.subtitle}>
              Tus favoritos, guardados en este dispositivo. Abre la ficha de un título y toca Mi lista para
              agregar o quitar.
            </Text>
          </>
        }
        renderItem={({ item }) => (
          <MovieCard item={item} onSelect={goToDetail} width={cardWidth} />
        )}
        ListEmptyComponent={
          // Estado vacío (Neón cine): corazón grande en degradado
          // + texto + botón que lleva a Películas.
          <View style={styles.emptyWrap}>
            <LinearGradient
              colors={gradientColors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.emptyIcon}>
              <Ionicons name="heart" size={44} color={colors.white} />
            </LinearGradient>
            <Text style={styles.emptyTitle}>Tu lista está vacía</Text>
            <Text style={styles.emptyText}>
              Abre la ficha de un título y toca Mi lista para agregar.
            </Text>
            <View style={styles.emptyBtn}>
              <GradientButton
                label="Explorar películas"
                onPress={() => navigation.navigate('Tabs', { screen: 'Movies' })}
              />
            </View>
          </View>
        }
        ListFooterComponent={<View style={{ height: 24 }} />}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingBottom: 24,
  },
  row: {
    justifyContent: 'flex-start',
    gap: GRID_GAP,
    marginBottom: 14,
    paddingHorizontal: screenPad,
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
    marginBottom: spacing.lg,
  },
  emptyWrap: {
    alignItems: 'center',
    paddingHorizontal: screenPad,
    paddingTop: 48,
    gap: 12,
  },
  emptyIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
  },
  emptyText: {
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyBtn: {
    width: '100%',
    marginTop: 8,
  },
});
