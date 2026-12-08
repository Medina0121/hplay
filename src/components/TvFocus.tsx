// Foco visible del control remoto (TV), en un solo sitio.
//
// Problema que arregla: en la ficha de Detalle solo el botón
// Reproducir tenía foco visible. Al moverte con el control a
// servicio, idioma, temporada, episodio, Mi lista o Compartir,
// nada cambiaba y no se sabía qué estaba seleccionado. Cada
// Pressable de TV debe pasar por aquí (o usar useTvFocus) para
// que el foco se vea igual en toda la app: borde cian grueso +
// fondo suave. En celular no hace nada visible: el foco solo
// existe con control/teclado.
//
// Uso:
//   <TvPressable style={styles.btn} onPress={...}>
//     <Text>Reproducir</Text>
//   </TvPressable>
//
// El estilo con foco se suma ENCIMA del style base, así que no
// hay que duplicar paddings ni colores en cada pantalla.

import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';
import { colors, focus, isTV } from '../theme';

export const useTvFocus = (): {
  focused: boolean;
  onFocus: () => void;
  onBlur: () => void;
} => {
  const [focused, setFocused] = useState(false);
  const onFocus = useCallback((): void => setFocused(true), []);
  const onBlur = useCallback((): void => setFocused(false), []);
  return { focused, onFocus, onBlur };
};

interface TvPressableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  /** Estilo extra solo cuando tiene el foco (además del anillo). */
  focusedStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const TvPressable = ({
  style,
  focusedStyle,
  children,
  onFocus,
  onBlur,
  ...rest
}: TvPressableProps): React.JSX.Element => {
  const { focused, onFocus: setFocused, onBlur: clearFocused } = useTvFocus();
  return (
    <Pressable
      {...rest}
      style={[
        style,
        isTV && focused ? styles.focused : null,
        isTV && focused ? focusedStyle : null,
      ]}
      onFocus={(e) => {
        setFocused();
        onFocus?.(e);
      }}
      onBlur={(e) => {
        clearFocused();
        onBlur?.(e);
      }}>
      {children}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  focused: {
    borderColor: focus.borderColor,
    borderWidth: focus.borderWidth,
    backgroundColor: focus.background,
  },
});

// Atajo para los casos que no pueden usar TvPressable (por
// ejemplo, un Pressable que ya gestiona su propio onFocus):
// style={[styles.btn, tvFocusRing(focused)]}
export const tvFocusRing = (focused: boolean): ViewStyle | null =>
  isTV && focused
    ? {
        borderColor: colors.cyan,
        borderWidth: focus.borderWidth,
        backgroundColor: focus.background,
      }
    : null;
