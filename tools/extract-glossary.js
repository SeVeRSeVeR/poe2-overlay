// Сборка русского глоссария для тултипов оверлея.
// Источник: poe2db.tw data_ru.json (та же структура, что GGG data.json, но с русскими строками).
// Join с data/tree.json — по key нода (и по позиции стата внутри нода).
// Запуск: node tools/extract-glossary.js (npm run glossary).
// Кэш сырого ответа: data/poe2db-data-ru.json (TTL 24 часа; offline-фолбэк по кэшу).
// Результат: data/glossary.json.

import { readFileSync, writeFileSync, statSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'data');
const TREE_VERSION = '1.0';
const SOURCE_URL = `https://poe2db.tw/data/passive-skill-tree/${TREE_VERSION}/data_ru.json`;
const RAW_CACHE = path.join(DATA_DIR, 'poe2db-data-ru.json');
const TREE_JSON = path.join(DATA_DIR, 'tree.json');
const GLOSSARY_OUT = path.join(DATA_DIR, 'glossary.json');
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 90_000;

// Та же нормализация разметки, что в extract-tree.js: [A|B] -> B, [X] -> X.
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
    console.warn(`Кэш ${RAW_CACHE} повреждён (${err.message}) — игнорирую`);
    return null;
  }
}

async function loadRawData() {
  mkdirSync(DATA_DIR, { recursive: true });
  const cached = loadCachedRaw();
  if (cached && cached.fresh) {
    console.log(`Кэш актуален (<24ч): ${RAW_CACHE}`);
    return { data: cached.json, fromCache: true };
  }
  try {
    const res = await fetch(SOURCE_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (res.status === 404) {
      throw new Error(
        `poe2db вернул 404 для ${SOURCE_URL} — версия дерева ${TREE_VERSION} может быть недоступна; проверьте URL/версию`,
      );
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
    const data = await res.json();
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

if (!existsSync(TREE_JSON)) {
  console.error(`Нет ${TREE_JSON} — сначала запусти: npm run extract`);
  process.exit(1);
}
const tree = JSON.parse(readFileSync(TREE_JSON, 'utf8'));
const { data: ru } = await loadRawData();

const glossary = {
  meta: {
    source: 'poe2db.tw data_ru.json',
    treeVersion: TREE_VERSION,
    fetchedAt: new Date().toISOString(),
  },
  nodes: {},   // EN name -> RU name
  stats: {},   // EN stat line -> RU stat line (без разметки)
  keywords: {}, // EN keyword -> RU term
};

let namedNodes = 0;
let matchedNodes = 0;
let totalStatLines = 0;
let matchedStatLines = 0;
let statLengthMismatches = 0;

for (const n of tree.nodes) {
  const rn = ru.nodes?.[n.key];
  if (!rn) continue;

  if (n.name) {
    namedNodes += 1;
    const ruName = stripMarkup(rn.name);
    if (ruName && ruName !== n.name) {
      glossary.nodes[n.name] = ruName;
      matchedNodes += 1;
    }
  }

  const enStats = n.stats || [];
  const ruStats = rn.stats || [];
  if (enStats.length !== ruStats.length) statLengthMismatches += 1;
  const count = Math.min(enStats.length, ruStats.length);
  for (let i = 0; i < count; i++) {
    const enLine = enStats[i];
    const ruRaw = ruStats[i];
    if (!enLine || !ruRaw) continue;
    totalStatLines += 1;
    const ruLine = stripMarkup(ruRaw);
    if (ruLine && ruLine !== enLine) {
      glossary.stats[enLine] = ruLine;
      matchedStatLines += 1;
    }
    // Ключевые слова из RU-разметки [EN|ru]
    for (const km of ruRaw.matchAll(/\[([^\]|]+)\|([^\]]+)\]/g)) {
      const kwEn = km[1].trim();
      const kwRu = stripMarkup(km[2]).trim();
      if (kwEn && kwRu) glossary.keywords[kwEn] = kwRu;
    }
  }
}

mkdirSync(DATA_DIR, { recursive: true });
writeFileSync(GLOSSARY_OUT, JSON.stringify(glossary));

console.log(`\nglossary.json записан: ${GLOSSARY_OUT}`);
console.log(`Имена нодов: ${matchedNodes}/${namedNodes} (${namedNodes ? Math.round((matchedNodes / namedNodes) * 100) : 0}%)`);
console.log(`Строки stats: ${matchedStatLines}/${totalStatLines} (${totalStatLines ? Math.round((matchedStatLines / totalStatLines) * 100) : 0}%)`);
console.log(`Ключевые слова: ${Object.keys(glossary.keywords).length}`);
if (statLengthMismatches > 0) {
  console.warn(`Нодов с несовпадением длины stats: ${statLengthMismatches} (переводы взяты по общим позициям)`);
}