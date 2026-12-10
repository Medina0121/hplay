// Referencia de navegación para navegar desde fuera de una
// pantalla (el receptor de "Enviar a TV" vive en AppProvider,
// por encima del NavigationContainer). Patrón estándar de
// React Navigation: RootNavigator le pasa ref={navigationRef}
// al NavigationContainer y AppProvider navega con
// navigationRef.navigate('Player', …) al recibir /play.

import { createNavigationContainerRef } from '@react-navigation/native';
import type { RootStackParamList } from './RootNavigator';

export const navigationRef = createNavigationContainerRef<RootStackParamList>();
