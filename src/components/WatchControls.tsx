// Selectores de servicio e idioma, y de temporada/episodio.
// En nativo no hay <select>: son botones de opción grandes y
// visibles (mejor para el dedo y para el control de la TV), con el
// mismo diseño oscuro de H!Play. Port de WatchControls.jsx +
// EpisodePicker.jsx del web app.

import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { EpisodeInfo, SeasonInfo } from '../types';
import { colors, sizes, spacing } from '../theme';
import { LANGS, SERVICES } from '../services/players';
import { tvFocusRing } from './TvFocus';

interface OptionRowProps {
  label: string;
  options: { value: string | number; label: string }[];
  selected: string | number;
  onSelect: (value: any) => void;
  // Salud del servidor (v1.6.0, solo en la fila de Servidor):
  // color del puntito por valor: verde = no ha fallado
  // recientemente, ámbar/gris = marcado como fallido para este
  // título. Solo visual, no cambia la lógica.
  dots?: Record<string, string>;
}

export const OptionRow = ({ label, options, selected, onSelect, dots }: OptionRowProps): React.JSX.Element => {
  // Foco TV: qué opción tiene el control encima. Sin esto, en TV
  // moverse entre servicios/idiomas/temporadas era invisible: la
  // opción ACTIVA se veía (borde rojo), pero la ENFOCADA no.
  const [focusedValue, setFocusedValue] = useState<string | null>(null);
  return (
    <View style={styles.block}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.options}>
        {options.map((o) => {
          const active = String(o.value) === String(selected);
          const focused = focusedValue === String(o.value);
          const dotColor = dots ? dots[String(o.value)] : undefined;
          return (
            <Pressable
              key={String(o.value)}
              style={[styles.option, active && styles.optionActive, tvFocusRing(focused)]}
              onPress={() => onSelect(o.value)}
              onFocus={() => setFocusedValue(String(o.value))}
              onBlur={() => setFocusedValue((cur) => (cur === String(o.value) ? null : cur))}>
              <View style={styles.optionContent}>
                {dotColor ? <View style={[styles.dot, { backgroundColor: dotColor }]} /> : null}
                <Text style={[styles.optionText, active && styles.optionTextActive]} numberOfLines={2}>
                  {o.label}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

interface WatchControlsProps {
  service: string;
  lang: string;
  onServiceChange: (service: string) => void;
  onLangChange: (lang: string) => void;
  // Servidores marcados como fallidos para este título (v1.6.0):
  // se pintan con puntito ámbar; los demás, verde.
  failedServices?: Set<string>;
}

// Servicio (MovieMaster/UnLimPlay) e idioma, con la advertencia de
// UnLimPlay visible cuando está seleccionado.
export const WatchControls = ({
  service,
  lang,
  onServiceChange,
  onLangChange,
  failedServices,
}: WatchControlsProps): React.JSX.Element => {
  const active = SERVICES.find((s) => s.id === service) || SERVICES[0];
  const dots: Record<string, string> = {};
  for (const s of SERVICES) {
    dots[s.id] = failedServices && failedServices.has(s.id) ? '#c9a227' : '#2ecc71';
  }
  return (
    <View>
      <OptionRow
        label="Servidor:"
        options={SERVICES.map((s) => ({ value: s.id, label: s.shortLabel }))}
        selected={service}
        onSelect={onServiceChange}
        dots={dots}
      />
      {active.warning ? (
        <View style={styles.warningRow}>
          <Ionicons name="warning" size={16} color="#ffcc00" />
          <Text style={styles.warning}>{active.warning}</Text>
        </View>
      ) : null}
      <OptionRow
        label="Idioma (MovieMaster):"
        options={LANGS.map((l) => ({ value: l.value, label: l.label }))}
        selected={lang}
        onSelect={onLangChange}
      />
      <Text style={styles.hint}>En UnLimPlay, VideoAPI y VideoApp el idioma se elige dentro de su propio reproductor.</Text>
    </View>
  );
};

interface EpisodePickerProps {
  seasons: SeasonInfo[];
  season: number;
  episode: number;
  episodes: EpisodeInfo[];
  onSeasonChange: (season: number) => void;
  onEpisodeChange: (episode: number) => void;
}

export const EpisodePicker = ({
  seasons,
  season,
  episode,
  episodes,
  onSeasonChange,
  onEpisodeChange,
}: EpisodePickerProps): React.JSX.Element => (
  <View>
    {seasons.length > 0 ? (
      <OptionRow
        label="Temporada:"
        options={seasons
          .filter((s) => s.season_number > 0)
          .map((s) => ({ value: s.season_number, label: s.name || 'Temporada ' + s.season_number }))}
        selected={season}
        onSelect={onSeasonChange}
      />
    ) : null}
    {episodes.length > 0 ? (
      <OptionRow
        label="Episodio:"
        options={episodes.map((e) => ({
          value: e.episode_number,
          label: e.episode_number + '. ' + e.name,
        }))}
        selected={episode}
        onSelect={onEpisodeChange}
      />
    ) : null}
  </View>
);

const styles = StyleSheet.create({
  block: {
    marginTop: spacing.md,
  },
  label: {
    color: colors.text,
    fontWeight: '700',
    fontSize: sizes.bodyFont,
    marginBottom: 6,
  },
  options: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  option: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 14,
    minHeight: sizes.touchMin,
    justifyContent: 'center',
    maxWidth: '100%',
  },
  optionActive: {
    borderColor: colors.red,
    backgroundColor: '#2a1215',
  },
  optionText: {
    color: colors.text,
    fontWeight: '600',
  },
  // Contenido de la opción: puntito de salud + etiqueta.
  optionContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  // Puntito de salud del servidor (v1.6.0): verde = sin fallos
  // recientes para este título, ámbar = marcado "No funciona".
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  optionTextActive: {
    color: colors.white,
    fontWeight: '800',
  },
  warningRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: spacing.sm,
  },
  warning: {
    color: '#ffcc00',
    lineHeight: 20,
    flex: 1,
  },
  hint: {
    color: colors.muted,
    fontSize: sizes.smallFont,
    marginTop: spacing.sm,
  },
});
