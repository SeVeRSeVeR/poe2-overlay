#!/usr/bin/env node
// Генератор pob2-ru/src/Modules/Lang_ru_glossary.lua — глоссарий игровых данных
// для i18n-слоя PoB2 (ветка ru). Запуск из корня оверлей-репо:
//   node tools/gen-lang-glossary.cjs [ver]   (ver по умолчанию "1_0")
//
// Источники:
//   data/glossary.json                  — nodes/stats/keywords (en→ru), по poe2db.tw data_ru
//   data/poe2db-data-ru.json            — русские имена классов и восхождений
//   data/labels-ru.json                 — en→ru стат-лейблы интерфейса PoB (BuildDisplayStats
//     и др.); если файла нет — секции labels/segments не пишутся (обратная совместимость).
//     Терминология — по официальной русской локализации PoE2 (poe2db.tw/ru) и
//     конвенциям форка; переводы поддерживаются вручную, генератор их не придумывает.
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

// --- 5b. labels-ru.json: стат-лейблы интерфейса (таблица labels + подстрочные segments) ---
// Файл опционален: если data/labels-ru.json отсутствует, секции labels/segments
// не пишутся (Lang_ru.lua деградирует до ru/ruPrefix/ruSegment, как раньше).
const labelsPath = path.join(ROOT, 'data', 'labels-ru.json');
const labels = fs.existsSync(labelsPath) ? readJson('data/labels-ru.json') : null;
if (labels) {
  for (const [k, v] of Object.entries(labels)) {
    if (typeof k !== 'string' || typeof v !== 'string') {
      throw new Error(`labels-ru.json: нестроговая пара ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
    }
  }
}

// Корпус строк для проверки безопасности подстрочных замен: все label-литералы
// `label = "..."` из исходников форка + все строковые литералы BuildDisplayStats.lua
// (warnFunc-сообщения и прочие рисуемые строки). Сегмент-замена S безопасна, если
// каждая строка корпуса, содержащая S как подстроку, сама есть в labels-ru.json
// (тогда она переводится целиком раньше, чем S сработает внутри неё).
function luaUnescape(s) {
  try { return JSON.parse('"' + s + '"'); } catch (e) { return s; }
}

function collectLabelCorpus() {
  const corpus = new Set();
  const srcRoot = path.join(ROOT, 'pob2-ru', 'src');
  const files = [];
  (function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (ent.name.endsWith('.lua')) files.push(p);
    }
  })(srcRoot);
  const labelRe = /label\s*=\s*"((?:[^"\\]|\\.)*)"/g;
  const anyStrRe = /"((?:[^"\\]|\\.)*)"/g;
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    let m;
    labelRe.lastIndex = 0;
    while ((m = labelRe.exec(src))) corpus.add(luaUnescape(m[1]));
    if (f.endsWith('BuildDisplayStats.lua')) {
      anyStrRe.lastIndex = 0;
      while ((m = anyStrRe.exec(src))) corpus.add(luaUnescape(m[1]));
    }
  }
  return corpus;
}

// Сегменты: лейблы с 2+ словами (однословные — только точная таблица labels:
// подстрочная замена одного слова задевает посторонние строки, напр. "Base" в
// "Base Type"/"Base Leech", "Armour" в "Body Armour"). Дополнительно — фильтр
// безопасности по корпусу (см. collectLabelCorpus). Порядок пар: длина по
// убыванию, затем лексикографически — более длинный лейбл заменяется раньше
// вложенного в него (Lang_ru применяет массив по порядку).
function buildSegments(labels, corpus) {
  if (!labels) return [];
  const labelSet = new Set(Object.keys(labels));
  const candidates = Object.keys(labels)
    .filter(k => k.trim().split(/\s+/).filter(Boolean).length >= 2);
  const excluded = [];
  const safe = [];
  for (const s of candidates) {
    let unsafeHolder = null;
    for (const L of corpus) {
      if (L !== s && L.includes(s) && !labelSet.has(L)) { unsafeHolder = L; break; }
    }
    if (unsafeHolder) excluded.push([s, unsafeHolder]);
    else safe.push(s);
  }
  safe.sort((a, b) => b.length - a.length || (a < b ? -1 : a > b ? 1 : 0));
  return { pairs: safe.map(en => [en, labels[en]]), excluded };
}

const corpus = labels ? collectLabelCorpus() : new Set();
const segmentInfo = buildSegments(labels, corpus);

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
out.push(`-- pob2-ru/src/TreeData/${ver}/tree.lua (join internalId<->name для классов/восхождений),`);
out.push('-- data/labels-ru.json (en→ru стат-лейблы интерфейса; секции labels/segments).');
out.push('-- Пересобрать: node tools/gen-lang-glossary.cjs ' + ver);
out.push('-- Подключение: Modules/Lang_ru.lua (хук в translate()).');
out.push('return {');
out.push(tableBlock('nodes', sortedEntries(nodes)));
out.push(tableBlock('stats', sortedEntries(stats)));
out.push(tableBlock('keywords', sortedEntries(keywords)));
out.push('  -- en→ru имена классов и восхождений (join по internalId/префиксу id;');
out.push('  -- EN-строка обязана встречаться в tree.lua, RU-строка — в poe2db-data-ru)');
out.push(tableBlock('classes', sortedEntries(classes)));
if (labels) {
  out.push('  -- en→ru стат-лейблы интерфейса (data/labels-ru.json): левая панель билда,');
  out.push('  -- заголовки breakdown-таблиц, лейблы в строках сравнения тултипов нод.');
  out.push('  -- Поиск в Lang_ru.lua: labels -> classes -> nodes -> stats.');
  out.push(tableBlock('labels', sortedEntries(labels)));
  out.push('  -- {en-фраза, ru-замена} — подстрочные замены лейблов внутри динамических');
  out.push('  -- строк («+0.1 Average Damage (+25.6%)»). Порядок пар значим: длина по');
  out.push('  -- убыванию (генератор), более длинный лейбл заменяется раньше вложенного.');
  out.push('  -- В сегменты не попадают однословные лейблы и лейблы, подстрочная замена');
  out.push('  -- которых задела бы другие строки корпуса (см. генератор, buildSegments).');
  out.push('  segments = {');
  for (const [en, ru] of segmentInfo.pairs) {
    out.push(`    { ${luaStr(en)}, ${luaStr(ru)} },`);
  }
  out.push('  },');
}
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
console.log(`labels: ${labels ? Object.keys(labels).length : 'нет файла data/labels-ru.json'}, segments: ${segmentInfo.pairs.length}, корпус проверки: ${corpus.size} строк`);
if (segmentInfo.excluded.length) {
  console.log('Исключены из segments (подстрочная замена задела бы другие строки корпуса):');
  for (const [s, h] of segmentInfo.excluded) console.log(`  ${JSON.stringify(s)} <- ${JSON.stringify(h.length > 70 ? h.slice(0, 70) + '…' : h)}`);
}
console.log('"Mauling Stuns" в nodes:', JSON.stringify(nodes['Mauling Stuns']));
console.log('Join классов/восхождений:');
for (const l of joinLog) console.log('  ' + l);
if (unmatchedAsc.length) console.log('Не сматчилось internalId (нет в poe2db): ' + unmatchedAsc.join(', '));
if (classesAbsentInTree.length) console.log('Классы poe2db, отсутствующие в tree.lua ' + ver + ': ' + classesAbsentInTree.join(', '));
for (const w of classWarnings) console.log('WARN: ' + w);
// Пересечения ключей (lookup-порядок в Lang_ru: labels -> classes -> nodes -> stats)
const nodeKeys = new Set(Object.keys(nodes));
const statKeys = new Set(Object.keys(stats));
const classKeys = new Set(Object.keys(classes));
const labelKeys = labels ? new Set(Object.keys(labels)) : new Set();
const crossNs = [...statKeys].filter(k => nodeKeys.has(k));
const crossNc = [...classKeys].filter(k => nodeKeys.has(k));
const crossSc = [...classKeys].filter(k => statKeys.has(k));
const crossL = [...labelKeys].filter(k => nodeKeys.has(k) || statKeys.has(k) || classKeys.has(k));
if (crossNs.length) console.log('Пересечение nodes/stats: ' + crossNs.join(', '));
if (crossNc.length) console.log('Пересечение nodes/classes: ' + crossNc.join(', '));
if (crossSc.length) console.log('Пересечение stats/classes: ' + crossSc.join(', '));
if (crossL.length) console.log('Пересечение labels с nodes/stats/classes (labels проверяются первыми): ' + crossL.join(', '));