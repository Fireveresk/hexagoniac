// CLI паков (HR-502): validate, lint, hash, bundle.
import { createHash } from 'node:crypto';
import { access, cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

import {
  loadPackRegistry,
  loadScenarioPack,
  loadThemePack,
} from '../packages/game-content/dist/index.js';

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function walk(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(path)));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

async function digest(path) {
  const body = await readFile(path);
  return { sha256: createHash('sha256').update(body).digest('hex'), bytes: body.length };
}

async function loadPack(directory) {
  if (await exists(join(directory, 'theme.json'))) return loadThemePack(directory);
  if (await exists(join(directory, 'scenario.json'))) return loadScenarioPack(directory);
  throw new Error(`В ${directory} нет theme.json или scenario.json`);
}

async function validate(directory) {
  const pack = await loadPack(directory);
  console.log(`OK ${pack.manifest.kind}:${pack.manifest.id} (${directory})`);
}

async function hash(directory, write) {
  const themePath = join(directory, 'theme.json');
  if (!(await exists(themePath))) throw new Error('hash поддерживает только темы');
  const manifest = JSON.parse(await readFile(themePath, 'utf8'));
  const assets = [];
  for (const asset of manifest.assets ?? []) {
    const info = await digest(join(directory, asset.path));
    assets.push({ path: asset.path, ...info });
  }
  console.log(JSON.stringify(assets, null, 2));
  if (write) {
    manifest.assets = assets;
    await writeFile(themePath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    console.log(`Обновлено ${assets.length} ассетов в ${themePath}`);
  }
}

async function bundle(directory, output) {
  const pack = await loadPack(directory);
  const target = resolve(output);
  await mkdir(target, { recursive: true });
  await cp(directory, target, { recursive: true });

  const files = [];
  for (const path of await walk(target)) {
    if (path.endsWith('bundle.json')) continue;
    const info = await digest(path);
    files.push({ path: relative(target, path).replaceAll('\\', '/'), ...info });
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  await writeFile(
    join(target, 'bundle.json'),
    `${JSON.stringify({ id: pack.manifest.id, kind: pack.manifest.kind, files }, null, 2)}\n`,
    'utf8',
  );
  console.log(`BUNDLE ${pack.manifest.id} → ${target} (${files.length} файлов)`);
}

const [command, directory, extra] = process.argv.slice(2);
if (!command || !directory) {
  console.error('Использование: packs.mjs <validate|lint|hash|bundle> <dir> [out|--write]');
  process.exit(2);
}

try {
  if (command === 'validate' || command === 'lint') await validate(directory);
  else if (command === 'registry') {
    const registry = await loadPackRegistry(directory);
    console.log(`OK registry: ${registry.entries.length} паков (${directory})`);
  } else if (command === 'hash') await hash(directory, extra === '--write');
  else if (command === 'bundle') {
    if (!extra) throw new Error('bundle требует выходной каталог');
    await bundle(directory, extra);
  } else {
    throw new Error(`Неизвестная команда: ${command}`);
  }
} catch (error) {
  console.error(`FAIL: ${error.message}`);
  process.exit(1);
}
