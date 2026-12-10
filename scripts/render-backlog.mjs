#!/usr/bin/env node
/**
 * Renders docs/plan/GITHUB_ISSUES.md from docs/plan/backlog.json and validates the backlog.
 * Single source of truth is the JSON; never hand-edit the generated Markdown.
 *
 * Usage: node scripts/render-backlog.mjs [--check]
 *   --check  validate only, do not write the file (useful in CI)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backlogPath = resolve(root, 'docs/plan/backlog.json');
const outPath = resolve(root, 'docs/plan/GITHUB_ISSUES.md');
const checkOnly = process.argv.includes('--check');

const backlog = JSON.parse(readFileSync(backlogPath, 'utf8'));
const errors = [];
const fail = (msg) => errors.push(msg);

const milestoneTitles = backlog.milestones.map((m) => m.title);
const labelNames = new Set(backlog.labels.map((l) => l.name));
const byId = new Map();

// --- validation -----------------------------------------------------------
for (const issue of backlog.issues) {
  if (byId.has(issue.id)) fail(`duplicate id: ${issue.id}`);
  byId.set(issue.id, issue);

  if (!/^HR-\d{3}$/.test(issue.id)) fail(`${issue.id}: id must match HR-NNN`);
  if (!milestoneTitles.includes(issue.milestone))
    fail(`${issue.id}: unknown milestone "${issue.milestone}"`);
  if (typeof issue.estimateDays !== 'number' || issue.estimateDays <= 0)
    fail(`${issue.id}: estimateDays must be > 0`);
  if (!Array.isArray(issue.acceptance) || issue.acceptance.length === 0)
    fail(`${issue.id}: acceptance must not be empty`);
  if (!Array.isArray(issue.tests) || issue.tests.length === 0)
    fail(`${issue.id}: tests must not be empty`);

  for (const label of labelsFor(issue)) {
    if (!labelNames.has(label)) fail(`${issue.id}: label not declared in backlog.labels: ${label}`);
  }
}

for (const issue of backlog.issues) {
  for (const dep of issue.dependsOn ?? []) {
    if (!byId.has(dep)) fail(`${issue.id}: unknown dependency ${dep}`);
  }
}

// cycle detection (DFS with colours)
const colour = new Map();
function visit(id, stack) {
  if (colour.get(id) === 'grey') {
    fail(`dependency cycle: ${[...stack, id].join(' -> ')}`);
    return;
  }
  if (colour.get(id) === 'black') return;
  colour.set(id, 'grey');
  for (const dep of byId.get(id)?.dependsOn ?? []) visit(dep, [...stack, id]);
  colour.set(id, 'black');
}
for (const id of byId.keys()) visit(id, []);

// every milestone must carry at least one issue
for (const title of milestoneTitles) {
  if (!backlog.issues.some((i) => i.milestone === title))
    fail(`milestone without issues: ${title}`);
}

if (errors.length > 0) {
  console.error(`Backlog validation failed (${errors.length}):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

// --- render ---------------------------------------------------------------
function labelsFor(issue) {
  return [
    `area/${issue.area}`,
    `type/${issue.type}`,
    `priority/${issue.priority}`,
    `owner/${issue.owner}`,
  ];
}

function fmtDays(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

const lines = [];
lines.push('# HEXREALMS — GitHub issues (MVP)');
lines.push('');
lines.push(
  '> **Сгенерировано** из `docs/plan/backlog.json` скриптом `scripts/render-backlog.mjs`.',
);
lines.push(
  '> Не редактировать вручную: правки вносятся в JSON, затем `node scripts/render-backlog.mjs`.',
);
lines.push('');
lines.push(`- Версия backlog: ${backlog.meta.backlogVersion}`);
lines.push(`- Версия спецификации: ${backlog.meta.specVersion}`);
lines.push(`- Дата: ${backlog.meta.generatedAt}`);
lines.push(
  `- Задач: **${backlog.issues.length}**, суммарная оценка: **${fmtDays(totalDays())} агент-дней**`,
);
lines.push('');
lines.push('## Как завести задачи в GitHub');
lines.push('');
lines.push('```bash');
lines.push('node scripts/render-backlog.mjs        # перерендерить этот файл');
lines.push('node scripts/import-github-issues.mjs --repo owner/name           # dry-run');
lines.push('node scripts/import-github-issues.mjs --repo owner/name --apply   # создать задачи');
lines.push('```');
lines.push('');
lines.push(
  'Импорт идемпотентен: задачи с совпадающим заголовком пропускаются. Требуется установленный `gh` и `--repo owner/name`.',
);
lines.push('');
lines.push('## Метки');
lines.push('');
lines.push('| Метка | Значение |');
lines.push('|---|---|');
for (const label of backlog.labels) {
  lines.push(`| \`${label.name}\` | ${label.description} |`);
}
lines.push('');
lines.push('## Сводка по вехам');
lines.push('');
lines.push('| Веха | Задач | Оценка, агент-дни | P0 |');
lines.push('|---|---:|---:|---:|');
for (const milestone of backlog.milestones) {
  const items = backlog.issues.filter((i) => i.milestone === milestone.title);
  const days = items.reduce((sum, i) => sum + i.estimateDays, 0);
  const p0 = items.filter((i) => i.priority === 'P0').length;
  lines.push(`| ${milestone.title} | ${items.length} | ${fmtDays(days)} | ${p0} |`);
}
lines.push('');

for (const milestone of backlog.milestones) {
  const items = backlog.issues.filter((i) => i.milestone === milestone.title);
  lines.push(`## ${milestone.title}`);
  lines.push('');
  lines.push(`_${milestone.description}_`);
  lines.push('');
  for (const issue of items) {
    lines.push(`### ${issue.id} — ${issue.title}`);
    lines.push('');
    lines.push(
      `- **Метки:** ${labelsFor(issue)
        .map((l) => `\`${l}\``)
        .join(' ')}`,
    );
    lines.push(
      `- **Владелец:** \`${issue.owner}\` · **Оценка:** ${fmtDays(issue.estimateDays)} агент-дня · **Приоритет:** ${issue.priority}`,
    );
    lines.push(
      `- **Зависит от:** ${issue.dependsOn.length ? issue.dependsOn.map((d) => `\`${d}\``).join(', ') : '—'}`,
    );
    lines.push('');
    lines.push('**Критерии приёмки**');
    lines.push('');
    for (const item of issue.acceptance) lines.push(`- [ ] ${item}`);
    lines.push('');
    lines.push('**Проверка**');
    lines.push('');
    for (const item of issue.tests) lines.push(`- ${item}`);
    lines.push('');
  }
}

function totalDays() {
  return backlog.issues.reduce((sum, i) => sum + i.estimateDays, 0);
}

const markdown = `${lines.join('\n')}`;
if (checkOnly) {
  let existing = '';
  try {
    existing = readFileSync(outPath, 'utf8');
  } catch {
    console.error(`${outPath} отсутствует. Запустите node scripts/render-backlog.mjs`);
    process.exit(1);
  }
  if (existing !== markdown) {
    console.error('docs/plan/GITHUB_ISSUES.md устарел: перерендерите его из backlog.json.');
    process.exit(1);
  }
  console.log(
    `Backlog OK: ${backlog.issues.length} issues, ${fmtDays(totalDays())} agent-days; rendered file is up to date.`,
  );
} else {
  writeFileSync(outPath, markdown, 'utf8');
  console.log(`Rendered ${outPath}`);
  console.log(`Backlog OK: ${backlog.issues.length} issues, ${fmtDays(totalDays())} agent-days.`);
}
