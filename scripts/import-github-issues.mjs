#!/usr/bin/env node
/**
 * Imports docs/plan/backlog.json into GitHub as labels, milestones and issues.
 *
 * Usage:
 *   node scripts/import-github-issues.mjs --repo owner/name            # dry run
 *   node scripts/import-github-issues.mjs --repo owner/name --apply    # write
 *
 * Idempotent: an issue whose title already exists is skipped, labels are upserted,
 * milestones are matched by title. Requires an authenticated GitHub CLI (`gh auth login`).
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backlog = JSON.parse(readFileSync(resolve(root, 'docs/plan/backlog.json'), 'utf8'));

const args = process.argv.slice(2);
const repoIndex = args.indexOf('--repo');
const repo = repoIndex >= 0 ? args[repoIndex + 1] : null;
const apply = args.includes('--apply');

if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
  console.error('Usage: node scripts/import-github-issues.mjs --repo owner/name [--apply]');
  process.exit(2);
}

function gh(ghArgs, { allowFailure = false } = {}) {
  const result = spawnSync('gh', ghArgs, { encoding: 'utf8' });
  if (result.error) {
    if (allowFailure) return result;
    console.error(`Не удалось запустить gh: ${result.error.message}`);
    console.error('Установите GitHub CLI: https://cli.github.com/ и выполните gh auth login.');
    process.exit(1);
  }
  if (result.status !== 0 && !allowFailure) {
    console.error(`gh ${ghArgs.join(' ')} завершился с кодом ${result.status}`);
    console.error(result.stderr || result.stdout);
    process.exit(1);
  }
  return result;
}

const version = gh(['--version'], { allowFailure: true });
if (apply && version.status !== 0) {
  console.error('GitHub CLI (gh) не найден. Установите его и выполните gh auth login.');
  process.exit(1);
}

const labelsFor = (issue) => [
  `area/${issue.area}`,
  `type/${issue.type}`,
  `priority/${issue.priority}`,
  `owner/${issue.owner}`,
];

function bodyFor(issue) {
  const lines = [];
  lines.push(`**Веха:** ${issue.milestone}`);
  lines.push(
    `**Область:** \`${issue.area}\` · **Тип:** \`${issue.type}\` · **Владелец:** \`${issue.owner}\``,
  );
  lines.push(`**Оценка:** ${issue.estimateDays} агент-дня`);
  lines.push('');
  lines.push('## Критерии приёмки');
  lines.push('');
  for (const item of issue.acceptance) lines.push(`- [ ] ${item}`);
  lines.push('');
  lines.push('## Проверка');
  lines.push('');
  for (const item of issue.tests) lines.push(`- ${item}`);
  lines.push('');
  lines.push('## Зависимости');
  lines.push('');
  lines.push(issue.dependsOn.length ? issue.dependsOn.map((d) => `\`${d}\``).join(', ') : 'Нет');
  lines.push('');
  lines.push('---');
  lines.push(
    '_Источник: `docs/plan/backlog.json`. Не редактировать вручную — правьте JSON и перегенерируйте._',
  );
  return lines.join('\n');
}

console.log(`Репозиторий: ${repo}`);
console.log(
  `Задач: ${backlog.issues.length}, вех: ${backlog.milestones.length}, меток: ${backlog.labels.length}`,
);
console.log(`Режим: ${apply ? 'APPLY' : 'DRY RUN (добавьте --apply, чтобы записать)'}`);

if (!apply) {
  for (const milestone of backlog.milestones) {
    const items = backlog.issues.filter((i) => i.milestone === milestone.title);
    console.log(`  ${milestone.title}: ${items.length} задач`);
  }
  console.log('\nDry run завершён. Изменения не внесены.');
  process.exit(0);
}

// --- labels ---------------------------------------------------------------
console.log('\nСоздаю/обновляю метки...');
for (const label of backlog.labels) {
  gh([
    'label',
    'create',
    label.name,
    '--color',
    label.color,
    '--description',
    label.description,
    '--force',
    '--repo',
    repo,
  ]);
}

// --- milestones -----------------------------------------------------------
console.log('Создаю/проверяю вехи...');
const existingMilestones = JSON.parse(
  gh(['api', `repos/${repo}/milestones?state=all&per_page=100`]).stdout,
);
const milestoneNumbers = new Map(existingMilestones.map((m) => [m.title, m.number]));
for (const milestone of backlog.milestones) {
  if (milestoneNumbers.has(milestone.title)) continue;
  const created = JSON.parse(
    gh([
      'api',
      `repos/${repo}/milestones`,
      '-f',
      `title=${milestone.title}`,
      '-f',
      `description=${milestone.description}`,
    ]).stdout,
  );
  milestoneNumbers.set(milestone.title, created.number);
}

// --- issues ---------------------------------------------------------------
console.log('Читаю существующие задачи...');
const existingIssues = JSON.parse(
  gh([
    'issue',
    'list',
    '--repo',
    repo,
    '--state',
    'all',
    '--limit',
    '1000',
    '--json',
    'number,title,body',
  ]).stdout,
);
const existingByTitle = new Map(existingIssues.map((i) => [i.title, i]));

const issueMap = {};
let created = 0;
let updated = 0;
let skipped = 0;

for (const issue of backlog.issues) {
  const title = `${issue.id} — ${issue.title}`;
  const existing = existingByTitle.get(title);
  if (existing) {
    if (existing.body !== bodyFor(issue)) {
      gh(['issue', 'edit', String(existing.number), '--repo', repo, '--body', bodyFor(issue)]);
      updated += 1;
    } else {
      skipped += 1;
    }
    issueMap[issue.id] = existing.number;
    continue;
  }
  const ghArgs = [
    'issue',
    'create',
    '--repo',
    repo,
    '--title',
    title,
    '--body',
    bodyFor(issue),
    '--milestone',
    issue.milestone,
  ];
  for (const label of labelsFor(issue)) ghArgs.push('--label', label);
  const result = gh(ghArgs);
  const match = result.stdout.match(/\/issues\/(\d+)/);
  if (match) issueMap[issue.id] = Number(match[1]);
  created += 1;
  process.stdout.write(`  + ${issue.id} (#${match ? match[1] : '?'})\n`);
}

writeFileSync(
  resolve(root, 'docs/plan/issue-map.json'),
  `${JSON.stringify(issueMap, null, 2)}\n`,
  'utf8',
);
console.log(
  `\nГотово: создано ${created}, обновлено ${updated}, без изменений ${skipped}. Карта задач: docs/plan/issue-map.json`,
);
