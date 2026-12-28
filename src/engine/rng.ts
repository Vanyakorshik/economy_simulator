// src/engine/rng.ts
// Детерминированный ГПСЧ (mulberry32).
// Одинаковый seed + одинаковые решения = одинаковый результат.

export interface RNG {
  next(): number;              // 0..1
  chance(p: number): boolean;  // true с вероятностью p
  range(min: number, max: number): number;
  pick<T>(items: T[]): T;
}

export function createRng(seed: number): RNG {
  let a = seed >>> 0;

  const next = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    chance: (p) => next() < p,
    range: (min, max) => min + next() * (max - min),
    pick: <T>(items: T[]) => items[Math.floor(next() * items.length)],
  };
}
