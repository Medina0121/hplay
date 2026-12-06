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
