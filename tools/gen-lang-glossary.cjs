#!/usr/bin/env node
// Генератор pob2-ru/src/Modules/Lang_ru_glossary.lua — глоссарий игровых данных
// для i18n-слоя PoB2 (ветка ru). Запуск из корня оверлей-репо:
//   node tools/gen-lang-glossary.cjs [ver]   (ver по умолчанию "1_0")
//
// Источники:
//   data/glossary.json                  — nodes/stats/keywords (en→ru), по poe2db.tw data_ru
//   data/poe2db-data-ru.json            — русские имена классов и восхождений
//   pob2-ru/src/TreeData/<ver>/tree.lua — английские имена классов/восхождений.
//     В poe2db-data-ru нет английских полей имён (name уже русское), поэтому
//     join выполняется по идентификаторам: ascendancy `internalId` в tree.lua
//     совпадает с `id` в poe2db-data-ru (напр. "Monk2"); имена классов выводятся
//     из префикса id восхождений класса (напр. "Witch3" -> Witch -> Ведьма).
//     Ни одна пара не создаётся без присутствия EN-строки в tree.lua и RU-строки
//     в poe2db-data-ru — «додумывания» переводов генератор не делает.
//
// Выход детерминирован: ключи сортируются, таймстемпы не пишутся.

'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const ver = process.argv[2] || '1_0';

function readJson(p) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
}

const glossary = readJson('data/glossary.json');
const poe2db = readJson('data/poe2db-data-ru.json');
const treePath = path.join(ROOT, 'pob2-ru', 'src', 'TreeData', ver, 'tree.lua');
const treeSrc = fs.readFileSync(treePath, 'utf8');

// --- Lua-строковые литералы: экранируем \ " и управляющие символы ---
function luaStr(s) {
  return '"' + String(s)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t') + '"';
}

function sortedEntries(obj) {
  return Object.keys(obj).sort().map(k => [k, obj[k]]);
}

// --- 1. nodes/stats/keywords из глоссария ---
const nodes = glossary.nodes || {};
const stats = glossary.stats || {};
const keywords = glossary.keywords || {};

// --- 2. tree.lua: английские имена восхождений ---
// Восхождение: блок с internalId="...", name="..." (id и name совпадают).
const ascRe = /internalId="((?:[^"\\]|\\.)*)",\s*name="((?:[^"\\]|\\.)*)"/g;

function unescape(s) { return JSON.parse('"' + s + '"'); }

const treeAscendancies = []; // [internalId, name]
const seenAsc = new Set();
let m;
while ((m = ascRe.exec(treeSrc))) {
  const id = unescape(m[1]);
  const name = unescape(m[2]);
  if (!seenAsc.has(id)) {
    seenAsc.add(id);
    treeAscendancies.push([id, name]);
  }
}
const internalIdCount = (treeSrc.match(/internalId=/g) || []).length;
if (treeAscendancies.length !== internalIdCount) {
  console.warn(`WARN: internalId в tree.lua: ${internalIdCount}, распарено пар (internalId,name): ${treeAscendancies.length}`);
}

// --- 3. poe2db-data-ru: русские имена классов/восхождений ---
// Класс -> EN-имя: префикс id его восхождений ("Witch3" -> "Witch").
// Восхождение: id -> ru-имя.
const classesRu = {};      // EN class name -> ru
const ascendanciesRu = {}; // internalId -> ru
const classWarnings = [];
for (const cls of poe2db.classes || []) {
  const prefixes = new Set();
  for (const asc of cls.ascendancies || []) {
    if (!asc || !asc.id) continue;
    const prefix = asc.id.match(/^[A-Za-z]+/);
    if (prefix) prefixes.add(prefix[0]);
    if (typeof asc.name === 'string' && asc.name && !asc.name.startsWith('[DNT')) {
      ascendanciesRu[asc.id] = asc.name;
    }
  }
  if (typeof cls.name !== 'string' || !cls.name) {
    classWarnings.push(`класс без имени: ${[...prefixes].join('/') || '?'}`);
    continue;
  }
  if (prefixes.size !== 1) {
    classWarnings.push(`класс ${cls.name}: неоднородные префиксы id восхождений: ${[...prefixes].join(', ')}`);
  }
  for (const p of prefixes) classesRu[p] = cls.name;
}

// --- 4. Join: en-имя (tree.lua) -> ru-имя (poe2db) ---
const classes = {};
const joinLog = [];
const unmatchedAsc = [];
for (const [internalId, enName] of treeAscendancies) {
  const ruName = ascendanciesRu[internalId];
  if (ruName) {
    if (classes[enName] && classes[enName] !== ruName) {
      classWarnings.push(`конфликт восхождения ${enName}: ${classes[enName]} vs ${ruName}`);
    }
    classes[enName] = ruName;
    joinLog.push(`${internalId}: ${enName} -> ${ruName}`);
  } else {
    unmatchedAsc.push(`${internalId} (${enName})`);
  }
}
// Классы: только те EN-имена, которые встречаются в tree.lua в кавычках (блок
// класса name="..." либо ссылка classesStart, напр. legacy-"Marauder").
const classesAbsentInTree = [];
for (const [enName, ruName] of Object.entries(classesRu)) {
  if (!treeSrc.includes('"' + enName + '"')) {
    classesAbsentInTree.push(enName);
    continue; // имени нет в дереве этой версии — в таблицу не берём
  }
  if (classes[enName] && classes[enName] !== ruName) {
    classWarnings.push(`конфликт класса ${enName}: ${classes[enName]} vs ${ruName}`);
  }
  classes[enName] = ruName;
  joinLog.push(`class ${enName} -> ${ruName}`);
}

// --- 5. Паттерны динамических строк тултипа ноды ---
// Фактический вид строк — pob2-ru/src/Classes/PassiveTreeView.lua (~2029-2092).
// "Gold"-строки склеены как "^xFFD700"..formatNumSep(N).." Gold ^7required to
// unallocate ..." — ведущий цветовой код в translate() уже снят, остаток имеет
// вид "<число> Gold ^7required to unallocate ...", поэтому паттерн ловит число
// ленивым захватом (разделитель тысяч любой — результат formatNumSep).
// Runtime-правила ("Grants Skill: X", "+N to <атрибут>") реализованы в Lang_ru.lua,
// здесь их нет. Порядок: первый сработавший паттерн побеждает.
const patterns = [
  ['^(%d+) points to node$', '%1 очков до ноды'],
  ['^(%d+) points to node %^8%(Can be allocated without pathing to it%)$', '%1 очков до ноды ^8(её можно выделить, не ведя к ней путь)'],
  ['^(%d+) nodes in trace path$', '%1 нод в трассировке пути'],
  ['^(%d+) points gained from unallocating these nodes$', '%1 очков получается при снятии этих нод'],
  ['^(.-) Gold %^7required to unallocate these nodes$', '%1 золота ^7нужно для снятия этих нод'],
  ['^(.-) Gold %^7required to unallocate this node$', '%1 золота ^7нужно для снятия этой ноды'],
];
for (const [pat, repl] of patterns) {
  // захват обязан присутствовать: string.match возвращает группы, иначе паттерн
  // бесполезен для подстановки %1. Захват — скобка без экранирования % перед ней.
  let hasCapture = false;
  for (let i = 0; i < pat.length; i++) {
    if (pat[i] === '(' && pat[i - 1] !== '%') { hasCapture = true; break; }
  }
  if (!hasCapture) {
    throw new Error(`паттерн без захвата: ${pat}`);
  }
  const replNoCaps = repl.replace(/%\d/g, '');
  if (replNoCaps.includes('%')) {
    throw new Error(`в replacement недопустимый %: ${repl}`);
  }
}

// --- 6. Сборка файла ---
function tableBlock(name, entries) {
  const lines = [`  ${name} = {`];
  for (const [k, v] of entries) {
    lines.push(`    [${luaStr(k)}] = ${luaStr(v)},`);
  }
  lines.push('  },');
  return lines.join('\n');
}

const out = [];
out.push('-- Автогенерация: tools/gen-lang-glossary.cjs (оверлей-репо PoE2). Не править вручную.');
out.push(`-- Источники: data/glossary.json (poe2db.tw data_ru), data/poe2db-data-ru.json,`);
out.push(`-- pob2-ru/src/TreeData/${ver}/tree.lua (join internalId<->name для классов/восхождений).`);
out.push('-- Пересобрать: node tools/gen-lang-glossary.cjs ' + ver);
out.push('-- Подключение: Modules/Lang_ru.lua (хук в translate()).');
out.push('return {');
out.push(tableBlock('nodes', sortedEntries(nodes)));
out.push(tableBlock('stats', sortedEntries(stats)));
out.push(tableBlock('keywords', sortedEntries(keywords)));
out.push('  -- en→ru имена классов и восхождений (join по internalId/префиксу id;');
out.push('  -- EN-строка обязана встречаться в tree.lua, RU-строка — в poe2db-data-ru)');
out.push(tableBlock('classes', sortedEntries(classes)));
out.push('  -- {luaPattern, replacement}; порядок значит: первый сработавший побеждает.');
out.push('  -- Числа/цветовые коды захватываются в %1; ведущий цветовой код уже снят хуком.');
out.push('  patterns = {');
for (const [pat, repl] of patterns) {
  out.push(`    { ${luaStr(pat)}, ${luaStr(repl)} },`);
}
out.push('  },');
out.push('}');
out.push('');

const outFile = path.join(ROOT, 'pob2-ru', 'src', 'Modules', 'Lang_ru_glossary.lua');
fs.writeFileSync(outFile, out.join('\n'), 'utf8');

// --- 7. Отчёт ---
console.log(`Записан ${path.relative(ROOT, outFile)} (${fs.statSync(outFile).size} байт)`);
console.log(`nodes: ${Object.keys(nodes).length}, stats: ${Object.keys(stats).length}, keywords: ${Object.keys(keywords).length}, classes: ${Object.keys(classes).length}, patterns: ${patterns.length}`);
console.log('"Mauling Stuns" в nodes:', JSON.stringify(nodes['Mauling Stuns']));
console.log('Join классов/восхождений:');
for (const l of joinLog) console.log('  ' + l);
if (unmatchedAsc.length) console.log('Не сматчилось internalId (нет в poe2db): ' + unmatchedAsc.join(', '));
if (classesAbsentInTree.length) console.log('Классы poe2db, отсутствующие в tree.lua ' + ver + ': ' + classesAbsentInTree.join(', '));
for (const w of classWarnings) console.log('WARN: ' + w);
// Пересечения ключей (lookup-порядок в Lang_ru: nodes -> stats -> classes)
const nodeKeys = new Set(Object.keys(nodes));
const statKeys = new Set(Object.keys(stats));
const classKeys = new Set(Object.keys(classes));
const crossNs = [...statKeys].filter(k => nodeKeys.has(k));
const crossNc = [...classKeys].filter(k => nodeKeys.has(k));
const crossSc = [...classKeys].filter(k => statKeys.has(k));
if (crossNs.length) console.log('Пересечение nodes/stats: ' + crossNs.join(', '));
if (crossNc.length) console.log('Пересечение nodes/classes: ' + crossNc.join(', '));
if (crossSc.length) console.log('Пересечение stats/classes: ' + crossSc.join(', '));