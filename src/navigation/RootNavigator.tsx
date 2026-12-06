// Navegación de H!Play con React Navigation.
// Tabs: Inicio, Películas, Series, Buscar, Mi Lista.
// Stack: Detalle, Reproductor, Género, Historial, Ajustes.
// En el web, esto era el router por hash (#/pelicula/:id…); en
// nativo, cada pantalla es una ruta del stack y el botón Atrás del
// sistema funciona igual.

import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Text } from 'react-native';
import type { TitleItem, TitleType } from '../types';
import { colors } from '../theme';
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

export type RootStackParamList = {
  Tabs: undefined;
  Detail: { type: TitleType; id: number; title?: string };
  Player: { item: TitleItem; season: number; episode: number; service: string; lang: string };
  Genre: { id: number; tipo: TitleType; name: string };
  History: undefined;
  Settings: undefined;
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

const tabIcon = (label: string, focused: boolean): React.JSX.Element => (
  <Text style={{ fontSize: 20, color: focused ? colors.red : colors.muted }}>{label}</Text>
);

const Tabs = (): React.JSX.Element => (
  <Tab.Navigator
    screenOptions={{
      headerShown: false,
      tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border },
      tabBarActiveTintColor: colors.text,
      tabBarInactiveTintColor: colors.muted,
    }}>
    <Tab.Screen
      name="Home"
      component={HomeScreen}
      options={{ title: 'Inicio', tabBarIcon: ({ focused }) => tabIcon('▶', focused) }}
    />
    <Tab.Screen
      name="Movies"
      component={MoviesScreen}
      options={{ title: 'Películas', tabBarIcon: ({ focused }) => tabIcon('🎬', focused) }}
    />
    <Tab.Screen
      name="Series"
      component={SeriesScreen}
      options={{ title: 'Series', tabBarIcon: ({ focused }) => tabIcon('📺', focused) }}
    />
    <Tab.Screen
      name="Search"
      component={SearchScreen}
      options={{ title: 'Buscar', tabBarIcon: ({ focused }) => tabIcon('🔍', focused) }}
    />
    <Tab.Screen
      name="MyList"
      component={MyListScreen}
      options={{ title: 'Mi Lista', tabBarIcon: ({ focused }) => tabIcon('♥', focused) }}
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
      <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Ajustes' }} />
    </Stack.Navigator>
  </NavigationContainer>
);
