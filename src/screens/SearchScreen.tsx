// Pantalla de búsqueda.
// REGLA ANTI-TRABA (la misma del web v4.1): escribir NUNCA navega.
// El texto vive solo en el estado local; la búsqueda corre con
// debounce de 300 ms y AbortController, y al dar Enter se busca
// igual. La entrada nunca se resetea desde la navegación, así el
// teclado no se cierra ni se comen las letras mientras escribes.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { TitleItem } from '../types';
import { colors, screenPad, spacing } from '../theme';
import { TitleGrid } from '../components/TitleGrid';
import { ErrorBox } from '../components/ErrorBox';
import { FALLBACK_TITLES, hasKey, normalizeItem, searchTmdb } from '../services/tmdb';
import type { RootStackParamList } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type SearchStatus = 'idle' | 'loading' | 'ok' | 'error';

export const SearchScreen = (): React.JSX.Element => {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<SearchStatus>('idle');
  const [items, setItems] = useState<TitleItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSearchRef = useRef('');

  const runSearch = useCallback(async (text: string): Promise<void> => {
    const clean = (text || '').trim();
    if (!clean) {
      setStatus('idle');
      setItems([]);
      setError(null);
      lastSearchRef.current = '';
      return;
    }
    if (lastSearchRef.current === clean && status === 'ok') {
      return;
    }
    lastSearchRef.current = clean;
    if (abortRef.current) {
      abortRef.current.abort();
    }
    if (!(await hasKey())) {
      const hits = FALLBACK_TITLES.filter((t) =>
        t.title.toLowerCase().includes(clean.toLowerCase()),
      ).map((t) => normalizeItem(t, t.type));
      setItems(hits);
      setStatus('ok');
      setError(null);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus('loading');
    try {
      const hits = await searchTmdb(clean, { signal: controller.signal });
      setItems(hits);
      setStatus('ok');
      setError(null);
    } catch (e: any) {
      if (e && e.name === 'AbortError') {
        return;
      }
      setStatus('error');
      setItems([]);
      setError(e?.message || 'La búsqueda falló.');
      setErrorKind(e?.isAuth ? 'auth' : e?.isNetwork ? 'network' : 'other');
    }
  }, [status]);

  // Al borrar el texto, el reseteo es inmediato y va en el
  // manejador (evento), no en un efecto: el lint prohíbe setState
  // síncrono dentro de efectos.
  const updateQuery = useCallback((text: string): void => {
    setQuery(text);
    if (!text.trim()) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setStatus('idle');
      setItems([]);
      setError(null);
    }
  }, []);

  // Escribir busca solo, con 300 ms de espera para no pedirle a
  // TMDB por cada letra. No hay navegación aquí: nada de cambiar
  // de pantalla ni de reseteo del texto mientras escribes.
  useEffect(() => {
    const text = query.trim();
    if (!text) {
      return undefined;
    }
    timerRef.current = setTimeout(() => runSearch(text), 300);
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [query, runSearch]);

  useEffect(
    () => (): void => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    },
    [],
  );

  const goToDetail = useCallback(
    (item: TitleItem): void => {
      navigation.navigate('Detail', { type: item.type, id: item.id, title: item.title });
    },
    [navigation],
  );

  const heading = query.trim() ? 'Resultados para “' + query.trim() + '”' : 'Buscar';

  // El buscador respeta el área segura: antes quedaba pegado al
  // techo (notch/status bar) porque el contenedor no sumaba el
  // inset superior. La barra queda fija arriba; los resultados
  // hacen scroll debajo de ella.
  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.lg }]}>
      <View style={styles.searchRow}>
        <TextInput
          style={styles.input}
          value={query}
          onChangeText={updateQuery}
          placeholder="Buscar película o serie…"
          placeholderTextColor={colors.muted}
          returnKeyType="search"
          autoComplete="off"
          autoCorrect={false}
          onSubmitEditing={() => runSearch(query)}
        />
        <Pressable style={styles.searchBtn} onPress={() => runSearch(query)} accessibilityLabel="Buscar">
          <Ionicons name="search" size={20} color={colors.text} />
        </Pressable>
        {query ? (
          <Pressable style={styles.clearBtn} onPress={() => updateQuery('')}>
            <Text style={styles.clearText}>Limpiar</Text>
          </Pressable>
        ) : null}
      </View>

      <Text style={styles.heading}>{heading}</Text>
      {status === 'loading' ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator color={colors.text} />
          <Text style={styles.muted}>Buscando…</Text>
        </View>
      ) : null}
      {status === 'error' && error ? (
        <ErrorBox
          title="La búsqueda falló"
          message={error}
          kind={errorKind}
          onRetry={() => runSearch(query)}
          onOpenSettings={() => navigation.navigate('Settings')}
        />
      ) : null}
      {status === 'ok' && items.length === 0 ? (
        <Text style={styles.muted}>
          No encontré nada con ese nombre. Prueba con otro título o revisa la ortografía.
        </Text>
      ) : null}
      {status === 'ok' && items.length > 0 ? (
        // La cuadrícula con scroll propio: antes su FlatList tenía
        // scrollEnabled=false dentro de un View sin scroll, así que
        // los resultados de abajo no se podían alcanzar con el dedo.
        <TitleGrid
          items={items}
          onSelect={goToDetail}
          scrollable
        />
      ) : null}
      {status === 'idle' ? (
        <Text style={styles.muted}>
          Escribe el nombre de una película o serie. La búsqueda usa tu llave de TMDB; sin llave
          busca solo en el catálogo de ejemplo.
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: screenPad,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: colors.black,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 48,
    fontSize: 16,
  },
  searchBtn: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearBtn: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  clearText: {
    color: colors.cyan,
    fontWeight: '700',
  },
  heading: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
    marginTop: spacing.lg,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: spacing.lg,
  },
  muted: {
    color: colors.muted,
    marginTop: spacing.lg,
    lineHeight: 20,
  },
});
