// Navegación de H!Play con React Navigation.
// Tabs: Inicio, Películas, Series, Buscar, Mi Lista.
// Stack: Detalle, Reproductor, Género, Historial, Ajustes.
// En el web, esto era el router por hash (#/pelicula/:id…); en
// nativo, cada pantalla es una ruta del stack y el botón Atrás del
// sistema funciona igual.
//
// En TV no hay barra inferior: el menú está a la izquierda, fijo
// (tabBarPosition 'left' + tabBar propia), porque bajar por todas
// las filas para llegar al menú no es usable con el control remoto.
// En celular se queda la barra inferior de siempre. Los iconos son
// Ionicons, no emojis.

import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import type { TitleItem, TitleType } from '../types';
import { colors, isTV, tvSafeTop } from '../theme';
import { HomeScreen } from '../screens/HomeScreen';
import { MoviesScreen } from '../screens/MoviesScreen';
import { SeriesScreen } from '../screens/SeriesScreen';
import { SearchScreen } from '../screens/SearchScreen';
import { MyListScreen } from '../screens/MyListScreen';
import { DetailScreen } from '../screens/DetailScreen';
import { PlayerScreen } from '../screens/PlayerScreen';
import { GenreScreen } from '../screens/GenreScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { TonightScreen } from '../screens/TonightScreen';
import { ArchivePlayerScreen } from '../screens/ArchivePlayerScreen';
import { TrailerScreen } from '../screens/TrailerScreen';
import { PinScreen } from '../screens/PinScreen';

export type RootStackParamList = {
  Tabs: undefined;
  Detail: { type: TitleType; id: number; title?: string };
  Player: { item: TitleItem; season: number; episode: number; service: string; lang: string; resumePosition?: number };
  Genre: { id: number; tipo: TitleType; name: string };
  History: undefined;
  Settings: undefined;
  Tonight: undefined;
  // Fase 3 (v1.4.0): Cine libre, tráiler y PIN del modo niños.
  ArchivePlayer: { identifier: string; title: string; mp4Url?: string };
  Trailer: { youtubeKey: string; title: string };
  Pin: { label: string };
};

export type TabParamList = {
  Home: undefined;
  Movies: undefined;
  Series: undefined;
  Search: undefined;
  MyList: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

type TabIconName = React.ComponentProps<typeof Ionicons>['name'];

const TAB_ICONS: Record<keyof TabParamList, TabIconName> = {
  Home: 'home',
  Movies: 'film',
  Series: 'tv',
  Search: 'search',
  MyList: 'heart',
};

const TAB_LABELS: Record<keyof TabParamList, string> = {
  Home: 'Inicio',
  Movies: 'Películas',
  Series: 'Series',
  Search: 'Buscar',
  MyList: 'Mi Lista',
};

// Barra lateral de TV: logo + las 5 secciones + Ajustes abajo.
// Es el tabBar propio del navegador (recibe state y navigation del
// tab): el botón activo se marca en rojo. Los botones son Pressable
// enfocables: con el control remoto se baja por ellos y a la derecha
// se entra al contenido. Ajustes no es un tab, es pantalla del stack:
// se llega con getParent().
//
// FOCO (7 dic 2026): antes no había ninguna marca de dónde estaba
// el control remoto en el menú: la ruta activa era roja, pero el
// FOCO no se veía y uno se perdía. Ahora cada ítem tiene dos
// estados distintos y visibles: ACTIVO (fondo rojo, la sección
// donde se está) y ENFOCADO (borde cian + fondo suave, donde está
// el control). Si un ítem está activo y enfocado a la vez, queda
// rojo con borde blanco.
const TvSidebar = React.memo(({ state, navigation }: BottomTabBarProps): React.JSX.Element => {
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const clearFocus = (key: string): void => {
    setFocusedKey((cur) => (cur === key ? null : cur));
  };
  return (
    <View style={styles.sidebar}>
      <Text style={styles.sidebarLogo}>H!Play</Text>
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const name = route.name as keyof TabParamList;
        const hasFocus = focusedKey === route.key;
        return (
          <Pressable
            key={route.key}
            style={[
              styles.sidebarItem,
              focused && styles.sidebarItemActive,
              hasFocus && styles.sidebarItemFocused,
              focused && hasFocus && styles.sidebarItemActiveFocused,
            ]}
            onPress={() => navigation.navigate(route.name)}
            onFocus={() => setFocusedKey(route.key)}
            onBlur={() => clearFocus(route.key)}
            hasTVPreferredFocus={index === 0}
            accessibilityLabel={TAB_LABELS[name]}>
            <Ionicons
              name={TAB_ICONS[name]}
              size={26}
              color={focused || hasFocus ? colors.white : colors.muted}
            />
            <Text
              style={[
                styles.sidebarLabel,
                focused && styles.sidebarLabelActive,
                hasFocus && !focused && styles.sidebarLabelFocused,
              ]}>
              {TAB_LABELS[name]}
            </Text>
          </Pressable>
        );
      })}
      <View style={styles.sidebarSpacer} />
      <Pressable
        style={[
          styles.sidebarItem,
          focusedKey === 'settings' && styles.sidebarItemFocused,
        ]}
        onPress={() => navigation.getParent()?.navigate('Settings')}
        onFocus={() => setFocusedKey('settings')}
        onBlur={() => clearFocus('settings')}
        accessibilityLabel="Ajustes">
        <Ionicons
          name="settings"
          size={26}
          color={focusedKey === 'settings' ? colors.white : colors.muted}
        />
        <Text
          style={[
            styles.sidebarLabel,
            focusedKey === 'settings' && styles.sidebarLabelFocused,
          ]}>
          Ajustes
        </Text>
      </Pressable>
    </View>
  );
});

TvSidebar.displayName = 'TvSidebar';

const Tabs = (): React.JSX.Element => (
  <Tab.Navigator
    // En TV el tabBar es la barra lateral; en celular, la inferior
    // (por defecto). El tabBar propio va como prop del navegador,
    // no en screenOptions.
    tabBar={isTV ? (props) => <TvSidebar {...props} /> : undefined}
    screenOptions={{
      headerShown: false,
      tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border },
      tabBarActiveTintColor: colors.text,
      tabBarInactiveTintColor: colors.muted,
      tabBarPosition: isTV ? 'left' : 'bottom',
    }}>
    <Tab.Screen
      name="Home"
      component={HomeScreen}
      options={{
        title: 'Inicio',
        tabBarIcon: ({ focused, color }) => (
          <Ionicons name="home" size={24} color={focused ? colors.red : color} />
        ),
      }}
    />
    <Tab.Screen
      name="Movies"
      component={MoviesScreen}
      options={{
        title: 'Películas',
        tabBarIcon: ({ focused, color }) => (
          <Ionicons name="film" size={24} color={focused ? colors.red : color} />
        ),
      }}
    />
    <Tab.Screen
      name="Series"
      component={SeriesScreen}
      options={{
        title: 'Series',
        tabBarIcon: ({ focused, color }) => (
          <Ionicons name="tv" size={24} color={focused ? colors.red : color} />
        ),
      }}
    />
    <Tab.Screen
      name="Search"
      component={SearchScreen}
      options={{
        title: 'Buscar',
        tabBarIcon: ({ focused, color }) => (
          <Ionicons name="search" size={24} color={focused ? colors.red : color} />
        ),
      }}
    />
    <Tab.Screen
      name="MyList"
      component={MyListScreen}
      options={{
        title: 'Mi Lista',
        tabBarIcon: ({ focused, color }) => (
          <Ionicons name="heart" size={24} color={focused ? colors.red : color} />
        ),
      }}
    />
  </Tab.Navigator>
);

export const RootNavigator = (): React.JSX.Element => (
  <NavigationContainer>
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '800' },
        contentStyle: { backgroundColor: colors.bg },
      }}>
      <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
      <Stack.Screen
        name="Detail"
        component={DetailScreen}
        options={({ route }) => ({ title: route.params.title || 'Ficha' })}
      />
      <Stack.Screen
        name="Player"
        component={PlayerScreen}
        options={{ title: 'Reproduciendo', headerShown: false }}
      />
      <Stack.Screen
        name="Genre"
        component={GenreScreen}
        options={({ route }) => ({ title: route.params.name })}
      />
      <Stack.Screen name="History" component={HistoryScreen} options={{ title: 'Historial' }} />
      <Stack.Screen name="Tonight" component={TonightScreen} options={{ title: 'Qué vemos esta noche' }} />
      <Stack.Screen
        name="ArchivePlayer"
        component={ArchivePlayerScreen}
        options={{ title: 'Cine libre', headerShown: false }}
      />
      <Stack.Screen
        name="Trailer"
        component={TrailerScreen}
        options={{ title: 'Tráiler', headerShown: false }}
      />
      <Stack.Screen name="Pin" component={PinScreen} options={{ title: 'PIN de adulto' }} />
      <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Ajustes' }} />
    </Stack.Navigator>
  </NavigationContainer>
);

const styles = StyleSheet.create({
  sidebar: {
    width: 220,
    backgroundColor: colors.bg,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    // La barra estaba pegada al borde izquierdo: en TV con
    // overscan el logo y el primer ítem se cortaban.
    paddingTop: tvSafeTop,
    paddingLeft: 24,
    paddingRight: 12,
    paddingBottom: 16,
  },
  sidebarLogo: {
    color: colors.text,
    fontSize: 30,
    fontWeight: '900',
    paddingHorizontal: 12,
    marginBottom: 24,
  },
  sidebarItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 56,
    borderRadius: 10,
    paddingHorizontal: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  sidebarItemActive: {
    backgroundColor: colors.red,
  },
  // Foco del control remoto: borde cian + fondo suave. Distinto
  // del activo (rojo), para que siempre se sepa dónde está el
  // control y en qué sección se está.
  sidebarItemFocused: {
    borderColor: colors.cyan,
    backgroundColor: colors.bgSoft,
  },
  sidebarItemActiveFocused: {
    borderColor: colors.white,
  },
  sidebarLabel: {
    color: colors.muted,
    fontSize: 18,
    fontWeight: '700',
  },
  sidebarLabelActive: {
    color: colors.white,
    fontWeight: '800',
  },
  sidebarLabelFocused: {
    color: colors.text,
    fontWeight: '800',
  },
  sidebarSpacer: {
    flex: 1,
  },
});
