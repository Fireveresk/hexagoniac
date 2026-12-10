/** Состояние xoshiro128**: четыре 32-битных слова. */
export type RngState = readonly [number, number, number, number];

export interface Rng {
  /** Следующее 32-битное беззнаковое значение. */
  nextUint32(): number;
  /** Целое в диапазоне [minInclusive, maxInclusive] без смещения. */
  nextInt(minInclusive: number, maxInclusive: number): number;
  /** Случайный элемент непустого массива. */
  pick<T>(items: readonly T[]): T;
  /** Новый массив в случайном порядке (Fisher–Yates), вход не мутируется. */
  shuffle<T>(items: readonly T[]): T[];
  /** Текущее состояние — для сериализации и отладки. */
  state(): RngState;
}

const UINT32_RANGE = 0x1_0000_0000;

function rotl(value: number, shift: number): number {
  return ((value << shift) | (value >>> (32 - shift))) >>> 0;
}

/**
 * xoshiro128** — быстрый целочисленный PRNG без плавающей точки.
 * Не криптостойкий; используется только для игровой детерминированной генерации.
 */
export function createRng(initial: RngState): Rng {
  let s0 = initial[0] >>> 0;
  let s1 = initial[1] >>> 0;
  let s2 = initial[2] >>> 0;
  let s3 = initial[3] >>> 0;

  if ((s0 | s1 | s2 | s3) === 0) {
    // Нулевое состояние вырождено: первые выходы остаются нулевыми.
    // Подставляем фиксированный ненулевой вектор целиком.
    s0 = 0x9e3779b9;
    s1 = 0x243f6a88;
    s2 = 0xb7e15162;
    s3 = 0xdeadbeef;
  }

  function nextUint32(): number {
    const result = Math.imul(rotl(Math.imul(s1, 5) >>> 0, 7), 9) >>> 0;
    const t = (s1 << 9) >>> 0;
    s2 = (s2 ^ s0) >>> 0;
    s3 = (s3 ^ s1) >>> 0;
    s1 = (s1 ^ s2) >>> 0;
    s0 = (s0 ^ s3) >>> 0;
    s2 = (s2 ^ t) >>> 0;
    s3 = rotl(s3, 11);
    return result;
  }

  function nextInt(minInclusive: number, maxInclusive: number): number {
    if (!Number.isInteger(minInclusive) || !Number.isInteger(maxInclusive)) {
      throw new Error('Границы nextInt должны быть целыми');
    }
    if (maxInclusive < minInclusive) {
      throw new Error(`Некорректный диапазон: ${minInclusive}..${maxInclusive}`);
    }
    const range = maxInclusive - minInclusive + 1;
    if (range > UINT32_RANGE) {
      throw new Error('Диапазон nextInt не может превышать 2^32');
    }
    // Отбрасываем хвост, чтобы избежать смещения.
    const limit = UINT32_RANGE - (UINT32_RANGE % range);
    let value = nextUint32();
    while (value >= limit) value = nextUint32();
    return minInclusive + (value % range);
  }

  function pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('pick: пустой массив');
    const item = items[nextInt(0, items.length - 1)];
    if (item === undefined) throw new Error('pick: недостижимое состояние');
    return item;
  }

  function shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = nextInt(0, i);
      const a = copy[i];
      const b = copy[j];
      if (a === undefined || b === undefined) throw new Error('shuffle: недостижимое состояние');
      copy[i] = b;
      copy[j] = a;
    }
    return copy;
  }

  return {
    nextUint32,
    nextInt,
    pick,
    shuffle,
    state: () => [s0, s1, s2, s3] as const,
  };
}
