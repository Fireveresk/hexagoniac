import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { type ScenarioPack, validateScenarioPack } from './scenario.js';

export interface LoadedScenarioPack {
  readonly manifest: ScenarioPack;
}

/** Загружает сценарий из каталога и валидирует его. Ошибка валидации — фатальна. */
export async function loadScenarioPack(directory: string): Promise<LoadedScenarioPack> {
  const raw = JSON.parse(await readFile(join(directory, 'scenario.json'), 'utf8')) as unknown;
  return { manifest: validateScenarioPack(raw) };
}
