// Pantalla del reproductor a pantalla completa: se usa desde Inicio
// (Seguir viendo) e Historial, donde no hay una ficha abierta. En la
// ficha de Detalle el reproductor va incrustado en la misma página
// (PlayerView inline). Toda la lógica vive en PlayerView.

import React from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/RootNavigator';
import { PlayerView } from '../components/PlayerView';

type Props = NativeStackScreenProps<RootStackParamList, 'Player'>;

export const PlayerScreen = ({ route, navigation }: Props): React.JSX.Element => {
  const { item, season, episode, service, lang, resumePosition } = route.params;
  return (
    <PlayerView
      item={item}
      season={season}
      episode={episode}
      initialService={service}
      initialLang={lang}
      layout="full"
      onClose={() => navigation.goBack()}
      initialPosition={resumePosition ?? 0}
    />
  );
};
