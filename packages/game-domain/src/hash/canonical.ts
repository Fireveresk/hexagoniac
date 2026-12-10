import { createHash } from 'node:crypto';

export type CanonicalValue =
  null | boolean | number | string | CanonicalValue[] | { [key: string]: CanonicalValue };

/**
 * Каноническая сериализация: ключи отсортированы, только целые числа.
 * Нужна для воспроизводимых хешей состояния (ADR-0003).
 */
export function canonicalStringify(value: CanonicalValue): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      throw new Error(`Канонический хеш допускает только целые числа, получено: ${value}`);
    }
    return String(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  const parts = keys.map((key) => {
    const item = value[key];
    if (item === undefined) throw new Error(`Канонический хеш не допускает undefined: ${key}`);
    return `${JSON.stringify(key)}:${canonicalStringify(item)}`;
  });
  return `{${parts.join(',')}}`;
}

export function hashCanonical(value: CanonicalValue): string {
  return createHash('sha256').update(canonicalStringify(value), 'utf8').digest('hex');
}
