// Извлечение данных дерева пассивок PoE2 из официального экспорта GGG.
// Источник: https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export (data.json)
// Запуск: node tools/extract-tree.js
//
// Кэш сырого ответа: data/poe2-skilltree-export.json (TTL 24 часа; при отсутствии сети — работа по кэшу).
// Результат нормализации: data/tree.json.

import { readFileSync, writeFileSync, statSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'data');
const SOURCE_URL = 'https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export/main/data.json';
const RAW_CACHE = path.join(DATA_DIR, 'poe2-skilltree-export.json');
const TREE_OUT = path.join(DATA_DIR, 'tree.json');
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 90_000;

// GGG-разметка: [Shock] -> Shock; [EnergyShield|Energy Shield] -> Energy Shield (альтернативы через |).
function stripMarkup(s) {
  if (typeof s !== 'string') return s;
  return s
    .replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2')
    .replace(/\[([^\]]+)\]/g, '$1');
}

function loadCachedRaw() {
  if (!existsSync(RAW_CACHE)) return null;
  const ageMs = Date.now() - statSync(RAW_CACHE).mtimeMs;
  try {
    return { fresh: ageMs < CACHE_TTL_MS, json: JSON.parse(readFileSync(RAW_CACHE, 'utf8')) };
  } catch (err) {
    // Битый кэш игнорируем — скачаем заново.
    console.warn(`Кэш ${RAW_CACHE} повреждён (${err.message}) — игнорирую`);
    return null;
  }
}

async function fetchRaw() {
  const res = await fetch(SOURCE_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  return await res.json();
}

async function loadRawData() {
  mkdirSync(DATA_DIR, { recursive: true });
  const cached = loadCachedRaw();
  if (cached && cached.fresh) {
    console.log(`Кэш актуален (<24ч): ${RAW_CACHE}`);
    return { data: cached.json, fromCache: true };
  }
  try {
    const data = await fetchRaw();
    writeFileSync(RAW_CACHE, JSON.stringify(data));
    console.log(`Скачано и закешировано: ${SOURCE_URL}`);
    return { data, fromCache: false };
  } catch (err) {
    if (cached) {
      console.warn(`Сеть недоступна (${err.message}) — использую устаревший кэш ${RAW_CACHE}`);
      return { data: cached.json, fromCache: true, stale: true };
    }
    throw new Error(`Сеть недоступна (${err.message}); кэш ${RAW_CACHE} отсутствует или повреждён`);
  }
}

// Эвристика определения типа нода. Поля data.json проверены фактически (декабрь 2025):
// есть isMastery, isJewelSocket, isKeystone, isNotable, isAscendancyStart, classStartIndex, ascendancyId.
// Поля isOnlyImage в экспорте НЕТ — fallback: «image»-нод = анонимный узел орбиты с пустыми name и icon.
// Поля ascendancyName в экспорте НЕТ — есть ascendancyId (напр. "Witch1"); имя резолвится через classes[].ascendancies.
function classifyNode(key, n, jewelSlotSet) {
  if (n.isMastery === true) return 'mastery';
  if (n.isJewelSocket === true || jewelSlotSet.has(String(key))) return 'jewelSocket';
  if (n.isKeystone === true) return 'keystone';
  if (n.isNotable === true) return 'notable';
  if (n.classStartIndex !== undefined) return 'classStart';
  if (n.isAscendancyStart === true) return 'ascendancyStart';
  if (!n.icon && !n.name) return 'image'; // fallback вместо отсутствующего isOnlyImage
  return 'normal';
}

// Нода classStart с именем "SIX" (id six704, позиция справа-сверху от центра) — это старт Shadow:
// в экспорте у неё не имя класса, а внутренний кодовый идентификатор. Остальные classStart-ноды
// называются UPPER-CASE именем класса и матчатся напрямую.
const CLASS_START_NAME_ALIAS = { SIX: 'Shadow' };

function normalize(data) {
  const jewelSlotSet = new Set((data.jewelSlots || []).map(String));

  // ascendancyId -> { name, className }
  const ascendancyMap = new Map();
  const classByName = new Map();
  for (const cls of data.classes || []) {
    classByName.set(cls.name.toUpperCase(), cls.name);
    for (const asc of cls.ascendancies || []) {
      ascendancyMap.set(asc.id, { name: asc.name, className: cls.name });
    }
  }

  const nodes = [];
  let excludedNoCoords = 0;
  for (const [key, n] of Object.entries(data.nodes)) {
    if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) {
      excludedNoCoords += 1; // нода без координат (в экспорте это 'root') — исключаем из отрисовки
      continue;
    }
    const asc = n.ascendancyId ? ascendancyMap.get(n.ascendancyId) : undefined;
    let className;
    let name = stripMarkup(n.name ?? '');
    if (n.classStartIndex !== undefined) {
      className = CLASS_START_NAME_ALIAS[name] ?? classByName.get(name.toUpperCase());
    } else if (asc) {
      className = asc.className;
      // Анонимные узлы орбит (image) с ascendancyId не трогаем — имя только для ascendancyStart.
      if (!name && n.isAscendancyStart === true) name = `Ascendancy start (${className})`;
    } else if (n.ascendancyId) {
      // Плейсхолдер-нода восхождения (id=null, пустое имя): у классов Templar/Marauder
      // в экспорте ascendancies пуст, поэтому имя восхождения не резолвится.
      // Класс выводим из префикса ascendancyId (напр. "Templar3" -> Templar).
      const prefix = /^([A-Za-z]+)/.exec(String(n.ascendancyId))?.[1];
      if (prefix) {
        className = classByName.get(prefix.toUpperCase()) ?? prefix;
        if (!name && n.isAscendancyStart === true) name = `Ascendancy start (${className})`;
      }
    }
    const node = {
      // key — канонический идентификатор графа: все ссылки out/in указывают на ключи объекта.
      // id — отображаемый идентификатор из экспорта: строка вроде "lightning14" у именованных
      // нодов; у 170 анонимных нодов орбит он null (тогда используем key).
      key: String(key),
      id: n.id ?? String(key),
      name,
      x: n.x,
      y: n.y,
      stats: (n.stats || []).map(stripMarkup),
      type: classifyNode(key, n, jewelSlotSet),
      icon: n.icon || '',
      out: n.out || [],
    };
    if (n.in && n.in.length) node.in = n.in;
    if (n.hideConnection === true) node.hideConnection = true; // скрывать исходящие связи при отрисовке
    if (!node.name && node.type === 'mastery') {
      // Единственная mastery без имени в экспорте (mastery_bleeding81) — имя из id.
      const m = /^mastery_([a-z]+)\d*$/.exec(node.id);
      if (m) node.name = m[1].charAt(0).toUpperCase() + m[1].slice(1) + ' Mastery';
    }
    if (n.flavourText !== undefined) {
      node.flavourText = Array.isArray(n.flavourText) ? n.flavourText.join(' ') : n.flavourText;
    }
    if (asc) node.ascendancyName = asc.name;
    if (className) node.className = className;
    const gsName = n.grantedSkill && (n.grantedSkill.typeLine || n.grantedSkill.name);
    if (gsName) node.grantedSkillName = gsName;
    nodes.push(node);
  }

  return {
    meta: {
      source: SOURCE_URL,
      fetchedAt: new Date().toISOString(),
      nodeCount: nodes.length,
      excludedNoCoords,
      minX: data.min_x,
      minY: data.min_y,
      maxX: data.max_x,
      maxY: data.max_y,
    },
    classes: (data.classes || []).map((c) => ({
      name: c.name,
      ascendancies: (c.ascendancies || []).map((a) => a.name),
    })),
    nodes,
  };
}

const { data, fromCache, stale } = await loadRawData();
const tree = normalize(data);
writeFileSync(TREE_OUT, JSON.stringify(tree));

// Сводка
const byType = {};
for (const n of tree.nodes) byType[n.type] = (byType[n.type] || 0) + 1;
console.log(`\ntree.json записан: ${TREE_OUT}`);
console.log(`Источник: ${tree.meta.source}${fromCache ? (stale ? ' (кэш, устарел)' : ' (кэш)') : ''}`);
console.log(`Нодов включено: ${tree.meta.nodeCount}, исключено без координат: ${tree.meta.excludedNoCoords}`);
console.log('По типам:');
for (const [t, c] of Object.entries(byType).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${t.padEnd(16)} ${c}`);
}
console.log(`Габариты: x [${tree.meta.minX} .. ${tree.meta.maxX}], y [${tree.meta.minY} .. ${tree.meta.maxY}]`);
console.log(`Классов: ${tree.classes.length}`);