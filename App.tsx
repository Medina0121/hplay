// H!Play — app nativa (React Native + Expo + react-native-tvos).
// Raíz: proveedor de estado + navegación. Reemplaza el App.tsx de
// la plantilla with-tv al copiar estos archivos al proyecto.

import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { AppProvider } from './src/state/AppProvider';
import { RootNavigator } from './src/navigation/RootNavigator';

const App = (): React.JSX.Element => (
  <AppProvider>
    <StatusBar style="light" />
    <RootNavigator />
  </AppProvider>
);

export default App;
