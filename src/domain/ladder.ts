import { addDays, type ISODate } from './dates';

/**
 * Progresión de dominadas con un peso fijo (una pesa rusa, una mancuerna): como no se puede subir
 * de dos en dos kilos, se progresa haciendo cada vez más trabajo con el mismo peso.
 *
 * Una escalera de seis peldaños, de 4 series de 1 a 5 series de 3 (tres repeticiones es lo que pide la
 * prueba). Se sube un peldaño cuando la sesión sale entera y sobra al menos una; al completar el último,
 * se pasa al siguiente peso disponible y se vuelve a empezar desde abajo.
 */
export const LADDER: readonly (readonly [sets: number, reps: number])[] = [
  [4, 1],
  [5, 1],
  [4, 2],
  [5, 2],
  [4, 3],
  [5, 3],
];

export interface WeightedSession {
  date: ISODate;
  weight: number;
  reps: number;
  sets: number;
  /** Lo que quedaba en la última serie: 0 nada · 1 una o dos · 2 tres o más. */
  reserve: 0 | 1 | 2 | null;
}

/** Salto máximo razonable al pasar de un peso al siguiente. */
export const MAX_JUMP_KG = 6;
/** Y el mínimo que merece volver a empezar la escalera: con botellas se podrían montar saltos de medio kilo. */
export const MIN_JUMP_KG = 2;

/** Días que cuenta una sesión para saber por dónde vas. Más antigua, se da por perdida la costumbre. */
const RECENT_DAYS = 28;

/**
 * Peldaño que demuestra una sesión: el más alto que se cumple con esas series y repeticiones.
 * Menos de cuatro series no llega al peldaño de esas repeticiones: cuenta como el anterior. -1 = por debajo de la escalera.
 */
export function rungOf(sets: number, reps: number): number {
  const r = Math.min(3, Math.floor(reps));
  if (r < 1) return -1;
  return (r - 1) * 2 + (sets >= 5 ? 1 : sets >= 4 ? 0 : -1);
}

export interface LadderStep {
  load: number;
  sets: number;
  reps: number;
  /** Posición en la escalera (0–5). */
  rung: number;
  note: string;
  /** Peso más alto con el que ya se ha entrenado de verdad (puede ser menor que `load` al pasar de peso). */
  proven: number;
}

const kg = (v: number) => String(v).replace('.', ',');
const text = (sets: number, reps: number) => `${sets} series de ${reps}`;

/**
 * Lo que toca hoy con lastre, a partir de las sesiones con peso apuntadas. `loads`: pesos que se pueden colgar.
 * Devuelve null si no hay ninguna sesión con peso reciente: entonces aún no se ha empezado con el lastre.
 */
export function ladderNext(sessions: readonly WeightedSession[], loads: readonly number[], today: ISODate): LadderStep | null {
  const recent = sessions.filter((s) => s.weight > 0 && s.reps > 0 && s.date <= today && s.date >= addDays(today, -RECENT_DAYS));
  if (recent.length === 0) return null;
  // Pesos posibles: los indicados y los que ya se han usado de verdad.
  const all = [...new Set([...loads.filter((l) => l > 0), ...recent.map((s) => s.weight)])].sort((a, b) => a - b);
  const level = (s: WeightedSession) => all.indexOf(s.weight) * 10 + rungOf(s.sets, s.reps);
  const top = Math.max(...recent.map(level));
  // La sesión más reciente al nivel más alto: lo que quedaba en ella decide si se sube.
  const best = recent.filter((s) => level(s) === top).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const load = best.weight;
  const rung = rungOf(best.sets, best.reps);
  const at = (r: number, note: string): LadderStep => ({ load, sets: LADDER[r][0], reps: LADDER[r][1], rung: r, note, proven: load });

  if (rung < 0) return at(0, `Con ${kg(load)} kg: empieza la escalera por ${text(4, 1)}.`);
  if (best.reserve === null) {
    return at(rung, `Repite ${text(...LADDER[rung])} con ${kg(load)} kg y apunta cuántas te quedaban: con eso decido si subes.`);
  }
  if (best.reserve === 0) return at(rung, `La última vez fue al límite: repite ${text(...LADDER[rung])} con ${kg(load)} kg hasta que sobre alguna.`);
  if (rung < LADDER.length - 1) {
    const next = LADDER[rung + 1];
    return at(rung + 1, `La última salió con margen: hoy ${text(next[0], next[1])} con ${kg(load)} kg.`);
  }
  // El siguiente peso: el primero que suba al menos 2 kg; si no lo hay, el mayor que se pueda montar por encima.
  const above = all.filter((l) => l > load);
  const heavier = above.find((l) => l - load >= MIN_JUMP_KG) ?? above[above.length - 1];
  // Un salto de más de 6 kg de golpe no es una progresión: es una lesión esperando.
  if (heavier !== undefined && heavier - load > MAX_JUMP_KG) {
    return at(rung, `Has completado la escalera con ${kg(load)} kg. El siguiente peso que tienes (${kg(heavier)} kg) queda demasiado lejos: mantén ${text(5, 3)} hasta tener algo intermedio.`);
  }
  if (heavier !== undefined) {
    return { load: heavier, sets: LADDER[0][0], reps: LADDER[0][1], rung: 0, proven: load, note: `Escalera completada con ${kg(load)} kg: pasas a ${kg(heavier)} kg y vuelves a empezar por ${text(4, 1)}.` };
  }
  return at(rung, `Has completado la escalera con ${kg(load)} kg, el peso más alto que tienes. Mantén ${text(5, 3)} o consigue más peso.`);
}

/** Texto de la escalera para enseñar por dónde se va: «3 de 6». */
export function ladderProgress(step: LadderStep): string {
  return `Peldaño ${step.rung + 1} de ${LADDER.length} con ${kg(step.load)} kg`;
}
