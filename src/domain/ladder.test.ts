/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { LADDER, ladderNext, rungOf, type WeightedSession } from './ladder';

const TODAY = '2026-12-07';
const s = (date: string, weight: number, sets: number, reps: number, reserve: 0 | 1 | 2 | null = 1): WeightedSession => ({ date, weight, sets, reps, reserve });
const next = (sessions: WeightedSession[], loads = [8, 10]) => {
  const n = ladderNext(sessions, loads, TODAY);
  return n ? [n.load, n.sets, n.reps] : null;
};

test('peldaño que demuestra una sesión', () => {
  assert.deepEqual(LADDER.map(([sets, reps]) => rungOf(sets, reps)), [0, 1, 2, 3, 4, 5]);
  // Menos de cuatro series cuenta como el peldaño anterior; más de tres repeticiones, como tres.
  assert.equal(rungOf(3, 2), 1);
  assert.equal(rungOf(3, 1), -1);
  assert.equal(rungOf(6, 5), 5);
});

test('escalera con peso fijo: sube con margen, repite al límite', () => {
  // Sin sesiones con peso todavía no hay escalera.
  assert.equal(next([]), null);
  assert.equal(next([s('2026-12-04', 0, 5, 2)]), null);
  // 4 series de 2 con 8 kg y con margen: toca 5 series de 2.
  assert.deepEqual(next([s('2026-12-04', 8, 4, 2, 1)]), [8, 5, 2]);
  // Al límite se repite; sin contestar, también, y pide la respuesta.
  assert.deepEqual(next([s('2026-12-04', 8, 4, 2, 0)]), [8, 4, 2]);
  assert.deepEqual(next([s('2026-12-04', 8, 4, 2, null)]), [8, 4, 2]);
  assert.match(ladderNext([s('2026-12-04', 8, 4, 2, null)], [8, 10], TODAY)!.note, /apunta cuántas te quedaban/);
  // Menos series de las del peldaño (el segundo día fuerte) no hace retroceder: manda lo mejor reciente.
  assert.deepEqual(next([s('2026-12-01', 8, 5, 2, 1), s('2026-12-03', 8, 3, 2, 2)]), [8, 4, 3]);
  // Tampoco un día sin lastre.
  assert.deepEqual(next([s('2026-12-01', 8, 5, 2, 1), s('2026-12-04', 0, 3, 3, 2)]), [8, 4, 3]);
});

test('al completar la escalera se pasa al siguiente peso y se vuelve a empezar', () => {
  assert.deepEqual(next([s('2026-12-04', 8, 5, 3, 1)]), [10, 4, 1]);
  // Con el peso más alto que hay, se mantiene arriba.
  const top = ladderNext([s('2026-12-04', 10, 5, 3, 2)], [8, 10], TODAY)!;
  assert.deepEqual([top.load, top.sets, top.reps], [10, 5, 3]);
  assert.match(top.note, /peso más alto/);
  // Un peso usado de verdad cuenta aunque no esté en la lista; y el siguiente es el siguiente de verdad.
  assert.deepEqual(next([s('2026-12-04', 8, 5, 3, 1)], []), [8, 5, 3]);
  assert.deepEqual(next([s('2026-12-04', 6, 5, 3, 1)], [8, 10]), [8, 4, 1]);
  // Ya con 10 kg, lo de 8 kg no manda.
  assert.deepEqual(next([s('2026-11-28', 8, 5, 3, 1), s('2026-12-04', 10, 4, 1, 1)]), [10, 5, 1]);
});

test('una sesión de hace más de cuatro semanas ya no cuenta', () => {
  assert.equal(next([s('2026-11-01', 8, 5, 2, 1)]), null);
});

test('no se salta a un peso demasiado lejano', () => {
  // Con pesa de 8 y mancuerna de 10 se pueden colgar 18 kg, pero de 10 a 18 no se pasa.
  const top = ladderNext([s('2026-12-04', 10, 5, 3, 2)], [8, 10, 18], TODAY)!;
  assert.deepEqual([top.load, top.sets, top.reps], [10, 5, 3]);
  assert.match(top.note, /demasiado lejos/);
});

test('con botellas en la mochila hay pesos intermedios: se sube de 2 en 2 kg', () => {
  // Pesa de 8 kg y dos botellas de 2 L: se pueden colgar 2, 4, 8, 10 y 12 kg.
  const loads = [2, 4, 8, 10, 12];
  assert.deepEqual(next([s('2026-12-04', 8, 5, 3, 1)], loads), [10, 4, 1]);
  assert.deepEqual(next([s('2026-12-04', 10, 5, 3, 1)], loads), [12, 4, 1]);
  // Con saltos de medio kilo disponibles no se sube de medio en medio: al menos 2 kg.
  assert.deepEqual(next([s('2026-12-04', 8, 5, 3, 1)], [8, 8.5, 9, 9.5, 10]), [10, 4, 1]);
  // Si lo único que hay por encima sube menos de 2 kg, se usa eso.
  assert.deepEqual(next([s('2026-12-04', 8, 5, 3, 1)], [8, 9]), [9, 4, 1]);
});
