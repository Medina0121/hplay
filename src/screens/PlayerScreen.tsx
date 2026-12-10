// Pantalla del reproductor a pantalla completa: se usa desde Inicio
// (Seguir viendo) e Historial, donde no hay una ficha abierta. En la
// ficha de Detalle el reproductor va incrustado en la misma página
// (PlayerView inline). Toda la lógica vive en PlayerView.
//
// Enviar a TV (v1.7.0, Ola 2A): en el celular, una píldora
// flotante arriba a la derecha manda este título a la TV con el
// servidor e idioma actuales y el minuto guardado. En TV el botón
// no se muestra (SendToTvButton devuelve null).

import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/RootNavigator';
import { PlayerView } from '../components/PlayerView';
import { SendToTvButton } from '../components/SendToTvButton';
import { useApp } from '../state/AppProvider';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Props = NativeStackScreenProps<RootStackParamList, 'Player'>;

export const PlayerScreen = ({ route, navigation }: Props): React.JSX.Element => {
  const { item, season, episode, service, lang, resumePosition } = route.params;
  const { history } = useApp();
  const insets = useSafeAreaInsets();
  // Minuto actual: el último guardado en el historial para este
  // título (PlayerView guarda cada 15 s de avance); si no hay,
  // el minuto con el que se abrió el reproductor.
  const savedEntry = history.find(
    (h) =>
      h.id === item.id &&
      h.type === item.type &&
      (h.season || 1) === season &&
      (h.episode || 1) === episode &&
      h.position > 0,
  );
  const position = savedEntry?.position ?? resumePosition ?? 0;
  return (
    <View style={styles.container}>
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
      <View style={[styles.sendWrap, { top: insets.top + 8 }]}>
        <SendToTvButton
          item={item}
          season={season}
          episode={episode}
          service={service}
          lang={lang}
          resumePosition={position}
          variant="floating"
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  // Píldora flotante sobre la esquina del video, como el botón
  // de cast de otros reproductores. Solo se ve en el celular.
  sendWrap: {
    position: 'absolute',
    right: 12,
  },
});
