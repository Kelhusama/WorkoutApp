/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildPlan, currentLevel, doneThisWeek, prescription } from '../domain/event';
import { exportBackup, importBackup } from './backup';
import { addTrialLog, deleteTrialLog, getLastBodyWeight, getTrialLogs, loadEventConfig } from './event';
import { migrate } from './schema';
import { createTestDb } from './testDb';

test('sesiones de la prueba: se guardan, ajustan lo que toca, se borran y van en la copia', async () => {
  const db = createTestDb();
  await migrate(db);
  assert.deepEqual(await getTrialLogs(db), []);
  assert.equal(await getLastBodyWeight(db), null);

  const a = await addTrialLog(db, { date: '2026-11-21', lift: 'dominada', weight: 0, reps: 1, sets: 6, reserve: 1 });
  await addTrialLog(db, { date: '2026-11-24', lift: 'peso_muerto', weight: 80, reps: 5, sets: 4, reserve: null });
  const logs = await getTrialLogs(db);
  assert.equal(logs.length, 2);
  const w8 = buildPlan()[0];
  assert.equal(doneThisWeek('dominada', w8, logs), 1);
  assert.equal(prescription('peso_muerto', w8, logs).weight, 80);
  assert.equal(currentLevel('peso_muerto', logs, '2026-11-25'), 92); // una sesión suave no baja de la marca de partida

  // No admite un ejercicio que no sea de la prueba.
  await assert.rejects(() => db.runAsync("INSERT INTO trial_log (date, lift, weight, reps, sets) VALUES ('2026-11-21', 'banca', 50, 5, 3)"));

  const backup = await exportBackup(db);
  const fresh = createTestDb();
  await migrate(fresh);
  await importBackup(fresh, JSON.parse(JSON.stringify(backup)));
  assert.equal((await getTrialLogs(fresh)).length, 2);

  await deleteTrialLog(db, a);
  assert.deepEqual((await getTrialLogs(db)).map((l) => l.lift), ['peso_muerto']);
});

test('la app decide una vez por semana los días de dominadas y lo guarda', async () => {
  const { eventConfig, pullFatigue, setEventConfig, todayPlan } = await import('../domain/event');
  const { today } = await import('../domain/dates');
  const db = createTestDb();
  await migrate(db);
  setEventConfig({ weekDays: {} });
  await loadEventConfig(db);
  const week = todayPlan(today()).week;
  if (!week || week.phase === 'descarga') return; // fuera del plan o en la descarga no se decide nada
  // Sin nada apuntado: cuatro días, y queda guardado.
  assert.equal(eventConfig.weekDays[week.from], 4);
  const saved = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', `event_days_${week.from}`);
  assert.equal(saved?.value, '4');
  // Aunque luego se apunten molestias, la semana ya decidida no cambia a mitad.
  await db.runAsync("INSERT INTO workout (date, type, title, state, created_at) VALUES (?, 'otro', 'x', 'molestias', 'x')", week.from);
  await loadEventConfig(db);
  assert.equal(eventConfig.weekDays[week.from], 4);
  assert.equal(typeof pullFatigue, 'function');
  setEventConfig({ weekDays: {} });
});
