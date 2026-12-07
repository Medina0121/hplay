// H!Play — app nativa (React Native + Expo + react-native-tvos).
// Raíz: código de acceso, proveedor de estado, navegación y aviso
// de actualizaciones. Reemplaza el App.tsx de la plantilla with-tv
// al copiar estos archivos al proyecto.

import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider } from './src/state/AppProvider';
import { RootNavigator } from './src/navigation/RootNavigator';
import { AccessGate } from './src/components/AccessGate';
import { UpdateChecker } from './src/components/UpdateChecker';

const App = (): React.JSX.Element => (
  // SafeAreaProvider explícito: useSafeAreaInsets (búsqueda) lo
  // necesita como ancestro; NavigationContainer ya trae uno
  // interno, pero este es el estándar y no estorba anidado.
  <SafeAreaProvider>
    <AccessGate>
      <AppProvider>
        <StatusBar style="light" />
        <RootNavigator />
        <UpdateChecker />
      </AppProvider>
    </AccessGate>
  </SafeAreaProvider>
);

export default App;
