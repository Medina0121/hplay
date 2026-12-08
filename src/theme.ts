// Diseño de H!Play: los mismos tokens del web app
// (ver-pelicula/src/styles.css): fondo azul oscuro, degradado
// rojo → naranja → rosa, cian para insignias HD. Sin `function`:
// solo arrow functions y constantes.

import { Platform } from 'react-native';

export const colors = {
  bg: '#0b0b12',
  bgSoft: '#16161f',
  bgCard: '#1d1d28',
  text: '#f5f5f5',
  muted: '#b3b3b3',
  red: '#e50914',
  redDark: '#b00610',
  orange: '#ff6a00',
  pink: '#ff2e88',
  cyan: '#22d3ee',
  border: '#2e2e3d',
  black: '#000000',
  white: '#ffffff',
} as const;

// Degradado principal (botones, logo, estados activos).
export const gradientColors: readonly [string, string, string] = [
  colors.red,
  colors.orange,
  colors.pink,
];

// La TV es 1080p y se ve desde lejos: todo más grande.
// El Mirati tiene 1 GB de RAM: nada de animaciones pesadas.
export const isTV = Platform.isTV;

// Ancho en porcentaje para barras de progreso: React Native tipa
// el ancho como DimensionValue (number | `${number}%`), y
// `percent + '%'` es un string genérico que el compilador rechaza.
// Este helper devuelve el tipo exacto que pide el estilo.
export const pct = (n: number): `${number}%` => `${n}%`;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

// ---- Márgenes seguros de TV (overscan) ----
// Las TV recortan entre un 2% y un 5% en cada borde (overscan):
// con 16 px el texto quedaba pegado a la "pared" y en algunas TV
// se cortaba. 48 px horizontales (~2,5% de 1920) y 32 px
// verticales dejan todo dentro de la zona segura. En celular
// sigue siendo 16 px. Usar screenPad para TODO padding/margen
// horizontal exterior de pantallas, filas y secciones en TV.
export const screenPad = isTV ? 48 : spacing.lg;
export const tvSafeTop = isTV ? 32 : 0;
export const tvSafeBottom = isTV ? 32 : 0;

// ---- Foco del control remoto (TV) ----
// Un solo sistema de foco para toda la app: borde cian grueso +
// fondo suave. Antes cada pantalla inventaba el suyo (o ninguno:
// en la ficha de Detalle solo Reproducir tenía foco visible y al
// moverte a servicio/idioma/Mi lista te perdías). El componente
// TvPressable (src/components/TvFocus.tsx) lo aplica; estos
// tokens son para los casos que necesitan el estilo a mano.
export const focus = {
  borderWidth: 3,
  borderColor: '#22d3ee',
  background: '#1a2b33',
} as const;

export const sizes = {
  // Ancho fijo de tarjeta por plataforma: ninguna tarjeta se mide
  // por su imagen, todas quedan iguales (misma regla que el web).
  cardWidth: isTV ? 168 : 122,
  cardRadius: 10,
  touchMin: 44,
  heroHeight: isTV ? 460 : 340,
  titleFont: isTV ? 26 : 20,
  bodyFont: isTV ? 18 : 15,
  smallFont: isTV ? 15 : 12,
} as const;
