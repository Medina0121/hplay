// Pantalla de emparejamiento y envío a TV (v1.7.0, Ola 2A).
// Flujo: buscar TVs en el WiFi (mDNS + UDP, 5 s) → elegir
// una → si ya está emparejada, enviar directo; si no, pedir
// el código de 6 dígitos que la TV muestra en Ajustes →
// "Enviar a TV" → reproducir. Respaldo: IP manual.
// Solo existe en el celular: SendToTvButton no se muestra en
// TV, así que a esta pantalla solo se llega desde el celular.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { colors, spacing } from '../theme';
import type { RootStackParamList } from '../navigation/RootNavigator';
import {
  TV_COMMAND_PORT,
  TvError,
  discoverTvs,
  forgetTv,
  getDeviceName,
  pairTv,
  probeTv,
  sendPlayToTv,
} from '../services/sendToTv';
import type { DiscoveredTv, RemotePlayPayload } from '../services/sendToTv';

type Props = NativeStackScreenProps<RootStackParamList, 'PairTv'>;

type Step = 'searching' | 'list' | 'code' | 'sending' | 'done';

export const PairTvScreen = ({ route, navigation }: Props): React.JSX.Element => {
  const { item, season, episode, service, lang, resumePosition } = route.params;
  // useMemo: sendTo/doPairAndSend dependen de este objeto y sin
  // memo cambiaría en cada render (aviso de exhaustive-deps).
  const payload: RemotePlayPayload = useMemo(
    () => ({
      tmdbId: item.id,
      type: item.type,
      title: item.title,
      year: item.year,
      poster: item.poster,
      season,
      episode,
      service,
      lang,
      resumePosition: resumePosition ?? 0,
    }),
    [item, season, episode, service, lang, resumePosition],
  );
  const [step, setStep] = useState<Step>('searching');
  const [tvs, setTvs] = useState<DiscoveredTv[]>([]);
  const [selected, setSelected] = useState<DiscoveredTv | null>(null);
  const [code, setCode] = useState('');
  const [manualIp, setManualIp] = useState('');
  const [manualBusy, setManualBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const search = useCallback(async (): Promise<void> => {
    setStep('searching');
    setError(null);
    setNotice(null);
    setSelected(null);
    try {
      const found = await discoverTvs(5000);
      if (!mountedRef.current) {
        return;
      }
      setTvs(found);
      setStep('list');
    } catch {
      if (!mountedRef.current) {
        return;
      }
      setTvs([]);
      setStep('list');
      setError('No se pudo buscar TVs. Revisa que el WiFi esté encendido.');
    }
  }, []);

  // Búsqueda inicial al entrar (mismo patrón que DetailScreen:
  // la carga vive en una función local del efecto).
  useEffect(() => {
    const run = (): void => {
      void search();
    };
    run();
  }, [search]);

  // Al terminar, volver solo a la ficha/reproductor.
  useEffect(() => {
    if (step !== 'done') {
      return;
    }
    const timer = setTimeout(() => navigation.goBack(), 1500);
    return () => clearTimeout(timer);
  }, [step, navigation]);

  const sendTo = useCallback(
    async (tv: DiscoveredTv): Promise<void> => {
      setError(null);
      setNotice(null);
      if (!tv.paired) {
        setSelected(tv);
        setCode('');
        setStep('code');
        return;
      }
      setSelected(tv);
      setStep('sending');
      try {
        await sendPlayToTv(tv, payload);
        if (!mountedRef.current) {
          return;
        }
        setStep('done');
      } catch (e: unknown) {
        if (!mountedRef.current) {
          return;
        }
        if (e instanceof TvError && (e.kind === 'unauthorized' || e.kind === 'not-paired')) {
          // El token ya no vale: pedir el código de nuevo.
          setTvs((cur) => cur.map((t) => (t.id === tv.id ? { ...t, paired: false } : t)));
          setSelected(tv);
          setCode('');
          setError(e.message);
          setStep('code');
          return;
        }
        setError(e instanceof Error ? e.message : 'No se pudo enviar a la TV.');
        setStep('list');
      }
    },
    [payload],
  );

  const doPairAndSend = useCallback(async (): Promise<void> => {
    if (!selected) {
      return;
    }
    const clean = code.replace(/[^0-9]/g, '');
    if (clean.length !== 6) {
      setError('El código tiene 6 dígitos. Está en la TV, en Ajustes → Enviar a TV.');
      return;
    }
    setError(null);
    setStep('sending');
    try {
      const deviceName = await getDeviceName();
      await pairTv(selected, clean, deviceName);
      await sendPlayToTv(selected, payload);
      if (!mountedRef.current) {
        return;
      }
      setStep('done');
    } catch (e: unknown) {
      if (!mountedRef.current) {
        return;
      }
      setError(e instanceof Error ? e.message : 'No se pudo emparejar con la TV.');
      setStep('code');
    }
  }, [selected, code, payload]);

  const doManualIp = useCallback(async (): Promise<void> => {
    const ip = manualIp.trim();
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
      setError('Escribe la IP como la muestra la TV, por ejemplo 192.168.1.23.');
      return;
    }
    setError(null);
    setNotice(null);
    setManualBusy(true);
    const reachable = await probeTv(ip);
    if (!mountedRef.current) {
      return;
    }
    setManualBusy(false);
    if (!reachable) {
      setError(
        'No hay ninguna TV H!Play en ' + ip + '. Abre H!Play en la TV y revisa la IP en Ajustes.',
      );
      return;
    }
    const tv: DiscoveredTv = {
      id: ip + ':' + TV_COMMAND_PORT,
      name: 'H!Play TV (' + ip + ')',
      address: ip,
      port: TV_COMMAND_PORT,
      source: 'manual',
      paired: false,
    };
    setTvs((cur) => (cur.some((t) => t.id === tv.id) ? cur : [tv, ...cur]));
    setSelected(tv);
    setCode('');
    setStep('code');
  }, [manualIp]);

  const doForget = useCallback(
    async (tv: DiscoveredTv): Promise<void> => {
      await forgetTv(tv.id);
      setTvs((cur) => cur.map((t) => (t.id === tv.id ? { ...t, paired: false } : t)));
      setNotice('Se olvidó "' + tv.name + '". Para volver a mandar habrá que emparejarla.');
    },
    [],
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Enviar a TV</Text>
      <Text style={styles.sub}>
        {item.title}
        {item.type === 'tv' ? ' · T' + season + ' E' + episode : ''}
        {' · ' + service}
      </Text>

      {step === 'searching' ? (
        <View style={styles.centerRow}>
          <ActivityIndicator color={colors.text} />
          <Text style={styles.text}>Buscando TVs en tu WiFi…</Text>
        </View>
      ) : null}

      {step === 'sending' ? (
        <View style={styles.centerRow}>
          <ActivityIndicator color={colors.text} />
          <Text style={styles.text}>Enviando a {selected?.name || 'la TV'}…</Text>
        </View>
      ) : null}

      {step === 'done' ? (
        <View style={styles.doneBox}>
          <Ionicons name="checkmark-circle" size={28} color="#2ecc71" />
          <Text style={styles.doneText}>Reproduciendo en {selected?.name || 'la TV'}.</Text>
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      {(step === 'list' || step === 'code') && tvs.length === 0 ? (
        <Text style={styles.text}>
          No se encontró ninguna TV. Abre H!Play en la TV y asegúrate de que el celular y la TV
          estén en el mismo WiFi. Si tu router bloquea el descubrimiento, escribe la IP de la TV
          abajo (está en Ajustes → Enviar a TV).
        </Text>
      ) : null}

      {(step === 'list' || step === 'code') && tvs.length > 0 ? (
        <>
          <Text style={styles.section}>TVs encontradas</Text>
          {tvs.map((tv) => (
            <View key={tv.id} style={styles.tvRow}>
              <Pressable style={styles.tvMain} onPress={() => void sendTo(tv)}>
                <Ionicons name="tv" size={22} color={colors.text} />
                <View style={styles.tvInfo}>
                  <Text style={styles.tvName}>{tv.name}</Text>
                  <Text style={styles.tvSub}>
                    {tv.address}
                    {tv.paired ? ' · Emparejada' : ' · Sin emparejar'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.muted} />
              </Pressable>
              {tv.paired ? (
                <Pressable style={styles.forgetBtn} onPress={() => void doForget(tv)}>
                  <Text style={styles.forgetLabel}>Olvidar</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </>
      ) : null}

      {step === 'code' && selected ? (
        <>
          <Text style={styles.section}>Emparejar con {selected.name}</Text>
          <Text style={styles.text}>
            En la TV, abre Ajustes → Enviar a TV y escribe el código de 6 dígitos que muestra.
            Solo se pide la primera vez.
          </Text>
          <TextInput
            style={styles.codeInput}
            value={code}
            onChangeText={(t) => setCode(t.replace(/[^0-9]/g, '').slice(0, 6))}
            placeholder="Código de 6 dígitos"
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            maxLength={6}
            autoFocus
          />
          <View style={styles.row}>
            <Pressable style={styles.primaryBtn} onPress={() => void doPairAndSend()}>
              <Text style={styles.primaryLabel}>Emparejar y enviar</Text>
            </Pressable>
            <Pressable
              style={styles.ghostBtn}
              onPress={() => {
                setSelected(null);
                setError(null);
                setStep('list');
              }}>
              <Text style={styles.ghostLabel}>Volver</Text>
            </Pressable>
          </View>
        </>
      ) : null}

      {step === 'list' ? (
        <>
          <Text style={styles.section}>O escribe la IP de la TV</Text>
          <Text style={styles.text}>
            La IP está en la TV, en Ajustes → Enviar a TV.
          </Text>
          <View style={styles.row}>
            <TextInput
              style={[styles.ipInput, styles.flexInput]}
              value={manualIp}
              onChangeText={setManualIp}
              placeholder="192.168.1.23"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable
              style={styles.ghostBtn}
              onPress={() => void doManualIp()}
              disabled={manualBusy}>
              <Text style={styles.ghostLabel}>{manualBusy ? 'Buscando…' : 'Buscar'}</Text>
            </Pressable>
          </View>
          <Pressable style={[styles.ghostBtn, styles.searchAgain]} onPress={() => void search()}>
            <Text style={styles.ghostLabel}>Buscar TVs de nuevo</Text>
          </Pressable>
        </>
      ) : null}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: 32,
  },
  title: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '900',
  },
  sub: {
    color: colors.muted,
    marginTop: 6,
    lineHeight: 20,
  },
  section: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
    marginTop: spacing.xl,
  },
  text: {
    color: colors.muted,
    marginTop: 8,
    lineHeight: 20,
  },
  centerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 24,
  },
  error: {
    backgroundColor: '#3a1114',
    borderWidth: 1,
    borderColor: colors.red,
    borderRadius: 8,
    padding: 12,
    marginTop: 12,
    color: colors.text,
    lineHeight: 20,
  },
  notice: {
    backgroundColor: '#2a2a10',
    borderWidth: 1,
    borderColor: '#6b6b1e',
    borderRadius: 8,
    padding: 12,
    marginTop: 12,
    color: colors.text,
    lineHeight: 20,
  },
  doneBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#0f2a18',
    borderWidth: 1,
    borderColor: '#2ecc71',
    borderRadius: 8,
    padding: 12,
    marginTop: 12,
  },
  doneText: {
    color: colors.text,
    fontWeight: '700',
    flex: 1,
    lineHeight: 20,
  },
  tvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 64,
    marginTop: 8,
  },
  tvMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  tvInfo: {
    flex: 1,
  },
  tvName: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 16,
  },
  tvSub: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 2,
  },
  forgetBtn: {
    borderWidth: 1,
    borderColor: colors.red,
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 40,
    justifyContent: 'center',
  },
  forgetLabel: {
    color: colors.red,
    fontWeight: '700',
  },
  codeInput: {
    backgroundColor: colors.black,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 56,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 6,
    textAlign: 'center',
    marginTop: 12,
  },
  ipInput: {
    backgroundColor: colors.black,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 48,
    fontSize: 16,
  },
  flexInput: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 12,
  },
  primaryBtn: {
    backgroundColor: colors.red,
    borderRadius: 8,
    paddingHorizontal: 18,
    minHeight: 48,
    justifyContent: 'center',
  },
  primaryLabel: {
    color: colors.white,
    fontWeight: '800',
  },
  ghostBtn: {
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 16,
    minHeight: 48,
    justifyContent: 'center',
  },
  ghostLabel: {
    color: colors.text,
    fontWeight: '700',
  },
  searchAgain: {
    marginTop: 12,
    alignSelf: 'flex-start',
  },
});
