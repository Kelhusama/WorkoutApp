import type { SQLiteDatabase } from 'expo-sqlite';

import { addDays, today as getToday } from '@/domain/dates';

import type { ISODate } from '@/domain/dates';
import { setEventConfig, type TrialLog, decidePullupDays, pullFatigue, todayPlan } from '@/domain/event';

export type SavedTrialLog = TrialLog & { id: number };

/** Sesiones apuntadas para la prueba, de la más antigua a la más reciente. */
export async function getTrialLogs(db: SQLiteDatabase): Promise<SavedTrialLog[]> {
  return db.getAllAsync<SavedTrialLog>('SELECT id, date, lift, weight, reps, sets, reserve, grip FROM trial_log ORDER BY date, id');
}

export async function addTrialLog(db: SQLiteDatabase, log: TrialLog): Promise<number> {
  const r = await db.runAsync(
    'INSERT INTO trial_log (date, lift, weight, reps, sets, reserve, grip) VALUES (?, ?, ?, ?, ?, ?, ?)',
    log.date,
    log.lift,
    log.weight,
    log.reps,
    log.sets,
    log.reserve,
    log.grip ?? null,
  );
  return r.lastInsertRowId;
}

export async function deleteTrialLog(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('DELETE FROM trial_log WHERE id = ?', id);
}

/** Último peso corporal apuntado, o null si no hay ninguno. */
export async function getLastBodyWeight(db: SQLiteDatabase): Promise<{ date: ISODate; weight: number } | null> {
  return db.getFirstAsync<{ date: ISODate; weight: number }>('SELECT date, weight FROM body_log ORDER BY date DESC LIMIT 1');
}

/** Lee la fecha y los objetivos guardados y los deja vigentes. Se llama al abrir la app. */
export async function loadEventConfig(db: SQLiteDatabase): Promise<void> {
  const rows = await db.getAllAsync<{ key: string; value: string }>("SELECT key, value FROM settings WHERE key LIKE 'event_%'");
  const v = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const num = (s: string | undefined) => (s && Number.isFinite(Number(s)) && Number(s) > 0 ? Number(s) : undefined);
  const targets: Partial<Record<'dominada' | 'peso_muerto', number>> = {};
  const pull = num(v.event_target_dominada);
  const dead = num(v.event_target_peso_muerto);
  if (pull !== undefined) targets.dominada = pull;
  if (dead !== undefined) targets.peso_muerto = dead;
  // Discos del cinturón: si nunca se ha dicho nada, se parte de que no hay ninguno.
  const plates = (v.event_plates ?? '')
    .split(',')
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
  // Días de dominadas ya decididos para cada semana (event_days_AAAA-MM-DD).
  const weekDays: Record<string, number> = {};
  for (const r of rows) if (r.key.startsWith('event_days_')) weekDays[r.key.slice('event_days_'.length)] = Number(r.value);
  setEventConfig({ date: /^\d{4}-\d{2}-\d{2}$/.test(v.event_date ?? '') ? v.event_date : undefined, targets, plates, weekDays });
  // Decidir los días de la semana no puede impedir que la app arranque.
  await decideWeek(db, weekDays).catch((e) => console.warn('No se pudieron decidir los días de dominadas de la semana', e));
}

/**
 * Decide, una sola vez por semana, cuántos días de dominadas tocan: tres si los brazos vienen cargados o se
 * apuntaron molestias en los últimos siete días; si no, cuatro. Queda guardado para que la semana no cambie a mitad.
 */
async function decideWeek(db: SQLiteDatabase, weekDays: Record<string, number>): Promise<void> {
  const today = getToday();
  const week = todayPlan(today).week;
  if (!week || week.phase === 'descarga' || weekDays[week.from]) return;
  const logs = await getTrialLogs(db);
  const since = addDays(week.from, -7);
  const states = await db.getAllAsync<{ state: string | null }>('SELECT state FROM workout WHERE date >= ? AND date < ?', since, week.from);
  const discomfort = states.some((s) => s.state === 'molestias') || states.filter((s) => s.state === 'cansado').length >= 2;
  const days = decidePullupDays({ fatigue: pullFatigue(logs, week.from) !== null, discomfort });
  await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', `event_days_${week.from}`, String(days));
  setEventConfig({ weekDays: { ...weekDays, [week.from]: days } });
}

export async function saveEventConfig(db: SQLiteDatabase, c: { date: ISODate; dominada: number; peso_muerto: number }): Promise<void> {
  const put = (key: string, value: string) =>
    db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
  await put('event_date', c.date);
  await put('event_target_dominada', String(c.dominada));
  await put('event_target_peso_muerto', String(c.peso_muerto));
  setEventConfig({ date: c.date, targets: { dominada: c.dominada, peso_muerto: c.peso_muerto } });
}

/** Marcas de colgarse, de la más antigua a la más reciente. */
export async function getHangLogs(db: SQLiteDatabase): Promise<{ id: number; date: ISODate; seconds: number }[]> {
  return db.getAllAsync<{ id: number; date: ISODate; seconds: number }>('SELECT id, date, seconds FROM hang_log ORDER BY date, id');
}

export async function addHangLog(db: SQLiteDatabase, date: ISODate, seconds: number): Promise<void> {
  await db.runAsync('INSERT INTO hang_log (date, seconds) VALUES (?, ?)', date, Math.round(seconds));
}

/** Guarda los discos que hay para el cinturón y los deja vigentes. */
export async function savePlates(db: SQLiteDatabase, plates: readonly number[]): Promise<void> {
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    'event_plates',
    plates.join(','),
  );
  setEventConfig({ plates: [...plates] });
}
