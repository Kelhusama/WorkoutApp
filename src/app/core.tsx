import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getPrescriptions } from '@/db/repo';
import { saveCoreSession } from '@/db/workouts';
import { formatLong, today as getToday } from '@/domain/dates';
import { prescriptionText } from '@/domain/format';
import { estimateMinutes } from '@/domain/guide';
import type { Feeling, Prescription } from '@/domain/progression';
import { CORE_DAY, exerciseFor, restSeconds } from '@/domain/templates';
import type { State } from '@/domain/workouts';
import { useUnsavedGuard } from '@/hooks/useUnsavedGuard';
import { syncReminders } from '@/notifications/reminders';
import { Button, Card, FeelingPicker, SectionTitle } from '@/ui/components';
import { GuidedSession } from '@/ui/GuidedSession';
import { colors, space, type } from '@/ui/theme';
import { StatePicker } from '@/ui/WorkoutFields';

/** Día de core: sesión guiada de abdomen y agarre con la pesa rusa y la mancuerna. */
export default function CoreScreen() {
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ date?: string }>();
  const today = getToday();
  const date = params.date && params.date <= today ? params.date : today;

  const [targets, setTargets] = useState<Record<string, Prescription> | null>(null);
  const [values, setValues] = useState<Record<string, number[]>>({});
  const [feeling, setFeeling] = useState<Feeling | null>(null);
  const [mood, setMood] = useState<State | null>(null);
  const [saved, setSaved] = useState<{ key: string; next: Prescription; changed: boolean }[] | null>(null);
  const [dirty, setDirty] = useState(false);
  const startedAt = useRef<number | null>(null);
  const allowLeave = useUnsavedGuard(dirty, 'la sesión de core');

  useEffect(() => {
    getPrescriptions(db, CORE_DAY).then((t) => {
      setTargets(t);
      setValues(Object.fromEntries(CORE_DAY.map((s) => [s.key, Array(t[s.key].sets).fill(t[s.key].reps)])));
    });
  }, [db]);

  if (!targets) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const minutes = estimateMinutes(
    CORE_DAY.map((s) => {
      const ex = exerciseFor(s);
      return { sets: targets[s.key].sets, amount: targets[s.key].reps, byTime: ex.measure === 'time', perSide: ex.perArm, rest: restSeconds(s) };
    }),
  );

  const save = async () => {
    if (!feeling) return;
    const real = startedAt.current ? (Date.now() - startedAt.current) / 60_000 : null;
    const result = await saveCoreSession(db, {
      date,
      feeling,
      state: mood,
      minutes: real && real >= 2 && real <= 120 ? Math.round(real) : null,
      slots: CORE_DAY,
      targets,
      values,
    });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setDirty(false);
    allowLeave();
    syncReminders(db);
    setSaved(result);
  };

  if (saved) {
    const ups = saved.filter((r) => r.changed);
    return (
      <View style={{ flex: 1, padding: space.lg, gap: space.md, paddingBottom: insets.bottom + space.xl }}>
        <Stack.Screen options={{ title: 'Core hecho' }} />
        <View style={{ alignItems: 'center', gap: space.sm, marginVertical: space.lg }}>
          <Ionicons name="trophy" size={52} color={colors.accent} />
          <Text style={type.hero}>¡Core hecho!</Text>
          <Text style={type.caption}>{formatLong(date)}</Text>
        </View>
        {ups.length > 0 && (
          <Card style={{ gap: space.sm }}>
            <Text style={type.subtitle}>Para la próxima vez</Text>
            {ups.map((r) => {
              const slot = CORE_DAY.find((s) => s.key === r.key)!;
              return (
                <Text key={r.key} style={type.caption}>
                  <Text style={{ color: colors.text }}>{exerciseFor(slot).name}:</Text> {prescriptionText(r.next, exerciseFor(slot))}
                </Text>
              );
            })}
          </Card>
        )}
        <Button label="Volver" onPress={() => router.back()} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: 'Día de core' }} />
      <GuidedSession
        slots={CORE_DAY}
        targetOf={(key) => targets[key]}
        values={values}
        onSets={(key, v) => {
          setDirty(true);
          setValues((prev) => ({ ...prev, [key]: v }));
        }}
        onStart={() => {
          startedAt.current = Date.now();
        }}
        intro={
          <>
            <Text style={type.overline}>{formatLong(date)}</Text>
            <Card style={{ gap: space.sm }}>
              <Text style={type.subtitle}>Abdomen y agarre · unos {minutes} minutos</Text>
              <Text style={type.caption}>
                El día que los brazos descansan de las dominadas. Un abdomen firme es lo que evita el balanceo en la dominada con lastre, y el paseo con la
                pesa trabaja el agarre.
              </Text>
              <Text style={type.caption}>Necesitas la barra, la pesa rusa de 8 kg y la mancuerna de 10 kg.</Text>
            </Card>
          </>
        }
        outro={
          <>
            <SectionTitle>¿Cómo estabas hoy?</SectionTitle>
            <StatePicker value={mood} onChange={setMood} />
            <SectionTitle>¿Cómo ha ido la sesión?</SectionTitle>
            <FeelingPicker value={feeling} onChange={setFeeling} />
            <Text style={type.caption}>{feeling ? '«Fácil» sube la próxima vez y «Dura» mantiene.' : 'Elige cómo ha ido para poder guardar.'}</Text>
            <Button label="Guardar la sesión de core" icon="checkmark-circle" onPress={save} disabled={!feeling} />
          </>
        }
        bottomInset={insets.bottom}
      />
    </View>
  );
}
