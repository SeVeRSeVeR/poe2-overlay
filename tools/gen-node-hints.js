// Генератор предвычисленных подсказок «следующие ноды» для дерева пассивок PoE2.
//
// Вход:  data/poe2-skilltree-export.json — официальный экспорт GGG (кэш tools/extract-tree.js).
// Выход: data/node-hints.json — топ-15 рекомендаций на каждый из 12 классов + порядок нод восхождений.
//
// Запуск: npm run gen-hints   (node tools/gen-node-hints.js)
// Тест:   npm run test-hints  (node --test tools/gen-node-hints.test.js)
//
// Подход — детерминированные графовые эвристики, без нейросетей. Факты о данных,
// проверенные по экспорту (декабрь 2026):
//
// 1. Стартовые ноды: в экспорте 6 нод с classStartIndex на 12 классов. classStartIndex —
//    пара индексов [старый, новый]: каждая стартовая нода обслуживает ДВА класса
//    (напр. MARAUDER=[0,6] — старт и для Marauder, и для Warrior; WITCH=[1,7] — Witch и
//    Sorceress). Подтверждение: BFS из 47175 (MARAUDER) достигает старт-нод всех шести
//    восхождений Marauder1-3 и Warrior1-3. Индексы 0..11 покрыты шестью стартами
//    ровно по одному разу.
//
// 2. Граф фактически неориентирован: in[] зеркалит out[] (исключение — служебный узел
//    'root' без координат). Направленный BFS только по out[] из старта даёт замкнутый
//    кластер 109–283 нод (старт + колёса восхождений) и не доходит до общей части дерева;
//    неориентированный BFS покрывает 5569 из 5593 нод. Поэтому расстояния считаем
//    неориентированным BFS от старта класса.
//
// 3. Принадлежность нода классу (для бонуса «тот же класс»):
//    (а) ascendancyId с префиксом имени класса или его пары (Warrior1 -> Warrior);
//    (б) «зона» — строгий минимум расстояния до одной из 6 стартовых нод.
//    Угловая эвристика (сектор от центра) не годится: внешние кластеры r>12000
//    распределены по секторам неравномерно, а старты лежат у самого центра.
//
// 4. Бонус «на пути к заметной ноде»: узел помечается, если лежит на цепочке родителей
//    BFS-дерева от старта к целевой notable/keystone того же класса (обход целей в
//    детерминированном порядке — по расстоянию и id).
//
// 5. Восхождения: колесо восхождения (17–23 ноды на ascendancyId) обходится BFS от его
//    start-ноды (isAscendancyStart) в пределах группы; порядок = (расстояние, orbit,
//    orbitIndex, id). У Marauder/Templar в classes[] ascendancies пуст (в нодах есть
//    legacy-группы Marauder1-3/Templar1-3 без имён и notables) — они пропускаются.
//    Witch3b ('Abyssal Lich') объявлен в classes[], но нод с ascendancyId=Witch3b нет —
//    пропускается с предупреждением.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW_PATH = path.join(ROOT, 'data', 'poe2-skilltree-export.json');
const OUT_PATH = path.join(ROOT, 'data', 'node-hints.json');

// Веса эвристики: близкая заметная нода должна конкурировать с далёким кейстоуном
// (кейстоун +120 на дистанции 12 = +60; notable +80 на дистанции 4 = +60).
const BONUS_KEYSTONE = 120;
const BONUS_NOTABLE = 80;
const BONUS_ASC_CLASS = 40; // нода восхождения своего класса или класса-пары
const BONUS_ZONE = 25; // нода в «зоне» класса (строгий минимум расстояния до старта)
const BONUS_ON_PATH = 30; // нода на пути к целевой notable/keystone того же класса
const STEP_PENALTY = 5; // штраф за каждый шаг от старта
const MAX_DIST = 12; // окно рекомендаций; если кандидатов меньше TOP_N — окно снимается
const TOP_N = 15;
const STATS_MAX_LEN = 140;

// GGG-разметка: [Shock] -> Shock; [EnergyShield|Energy Shield] -> Energy Shield (альтернативы через |).
export function stripMarkup(s) {
  if (typeof s !== 'string') return s;
  return s
    .replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2')
    .replace(/\[([^\]]+)\]/g, '$1');
}

function shortStats(n) {
  const stats = (n.stats || [])
    .map((s) =>
      stripMarkup(s)
        .replace(/<[^>]+>/g, '') // <underline> и прочие теги разметки GGG
        .replace(/[{}]/g, '') // ссылки на скиллы: {Life Remnants} -> Life Remnants
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean);
  if (!stats.length) return '';
  const joined = stats.join(' ');
  return joined.length > STATS_MAX_LEN ? joined.slice(0, STATS_MAX_LEN - 1) + '…' : joined;
}

// Детерминированное сравнение ключей нод: числовые строки — численно, иначе лексикографически.
function cmpId(a, b) {
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
  return a < b ? -1 : a > b ? 1 : 0;
}

// Неориентированный BFS (out[] + in[]) от старта: расстояния и родители (для цепочек путей).
export function bfsUndirected(nodes, startKey) {
  const dist = new Map([[startKey, 0]]);
  const parent = new Map();
  const queue = [startKey];
  while (queue.length) {
    const cur = queue.shift();
    const n = nodes[cur];
    if (!n) continue;
    const neighbors = [...(n.out || []), ...(n.in || [])];
    for (const nb of neighbors) {
      if (!dist.has(nb)) {
        dist.set(nb, dist.get(cur) + 1);
        parent.set(nb, cur);
        queue.push(nb);
      }
    }
  }
  return { dist, parent };
}

// Префикс ascendancyId: 'Warrior1' -> 'Warrior', 'Witch3b' -> 'Witch'.
function ascPrefix(n) {
  if (!n.ascendancyId) return null;
  const m = /^([A-Za-z]+)/.exec(String(n.ascendancyId));
  return m ? m[1] : null;
}

function hasCoords(n) {
  return Number.isFinite(n.x) && Number.isFinite(n.y);
}

export function generate(data) {
  const nodes = data.nodes;
  const classes = data.classes || [];
  const warnings = [];

  // --- 1. Стартовые ноды: classStartIndex — пара индексов классов на одну ноду ---
  const startNodeList = [];
  for (const [key, n] of Object.entries(nodes)) {
    if (Array.isArray(n.classStartIndex) && n.classStartIndex.length >= 2) {
      startNodeList.push({ key, node: n, indices: n.classStartIndex });
    }
  }
  const classStart = new Map(); // индекс класса -> { key, twinIndex }
  for (const s of startNodeList) {
    for (const idx of s.indices) {
      if (classStart.has(idx)) {
        warnings.push(`класс ${classes[idx]?.name ?? idx}: несколько стартовых нод — использую первую найденную`);
        continue;
      }
      classStart.set(idx, { key: s.key, twinIndex: s.indices.find((i) => i !== idx) });
    }
  }

  // --- 2. BFS от каждой уникальной стартовой ноды ---
  const bfsByKey = new Map();
  const uniqueStarts = [...new Set(startNodeList.map((s) => s.key))];
  for (const key of uniqueStarts) bfsByKey.set(key, bfsUndirected(nodes, key));

  // --- 3. Принадлежность «зоне» класса: строгий минимум расстояния до одного из стартов ---
  const attrStart = new Map(); // key ноды -> ключ стартовой ноды (если минимум единственный)
  for (const [key, n] of Object.entries(nodes)) {
    if (!hasCoords(n)) continue;
    let best = Infinity;
    let bestStart = null;
    let tied = false;
    for (const sk of uniqueStarts) {
      const d = bfsByKey.get(sk).dist.get(key);
      if (d === undefined) continue;
      if (d < best) { best = d; bestStart = sk; tied = false; }
      else if (d === best) tied = true;
    }
    if (!tied && bestStart !== null) attrStart.set(key, bestStart);
  }

  // --- Восхождения: имена и start-ноды из классов и нод ---
  const ascNameById = new Map();
  for (const cls of classes) {
    for (const asc of cls.ascendancies || []) ascNameById.set(asc.id, asc.name);
  }
  const ascStartByKey = new Map(); // ascendancyId -> ключ start-ноды
  const ascIdCounts = new Map();
  for (const [key, n] of Object.entries(nodes)) {
    if (n.ascendancyId) ascIdCounts.set(n.ascendancyId, (ascIdCounts.get(n.ascendancyId) || 0) + 1);
    if (n.isAscendancyStart === true && n.ascendancyId) {
      if (ascStartByKey.has(n.ascendancyId)) {
        warnings.push(`ascendancyId ${n.ascendancyId}: несколько start-нод — использую первую найденную`);
        continue;
      }
      ascStartByKey.set(n.ascendancyId, key);
    }
  }

  const outClasses = [];

  for (let i = 0; i < classes.length; i += 1) {
    const cls = classes[i];
    const cs = classStart.get(i);
    if (!cs) {
      warnings.push(`класс ${cls.name}: стартовая нода не найдена — рекомендации пропущены`);
      continue;
    }
    const startKey = cs.key;
    const { dist, parent } = bfsByKey.get(startKey);
    const twinIndex = cs.twinIndex;
    const twinName = twinIndex !== undefined ? classes[twinIndex]?.name : undefined;
    const clsLower = String(cls.name).toLowerCase();

    // Цели для бонуса «на пути»: notable/keystone своего класса или класса-пары.
    const targets = [];
    for (const [key, n] of Object.entries(nodes)) {
      if (!hasCoords(n) || n.isJewelSocket === true) continue;
      const d = dist.get(key);
      if (d === undefined || d < 1) continue;
      const nm = stripMarkup(n.name || '');
      if (!nm) continue;
      if (!(n.isNotable === true || n.isKeystone === true)) continue;
      const prefix = ascPrefix(n);
      const ownOrTwin =
        (prefix && prefix.toLowerCase() === clsLower) ||
        (twinName && prefix && prefix.toLowerCase() === String(twinName).toLowerCase());
      const zone = attrStart.get(key) === startKey;
      if (!ownOrTwin && !zone) continue;
      targets.push({ key, name: nm, d });
    }
    targets.sort((a, b) => a.d - b.d || cmpId(a.key, b.key));

    // Помечаем узлы на цепочках родителей BFS-дерева к целям (первый цель-имя сохраняется).
    const onPath = new Map();
    for (const t of targets) {
      let cur = parent.get(t.key);
      while (cur !== undefined && cur !== startKey) {
        if (!onPath.has(cur)) onPath.set(cur, t.name);
        cur = parent.get(cur);
      }
    }

    // Кандидаты и скоринг.
    const collect = (maxDist) => {
      const cands = [];
      for (const [key, n] of Object.entries(nodes)) {
        if (!hasCoords(n) || n.isJewelSocket === true) continue;
        const d = dist.get(key);
        if (d === undefined || d < 1 || d > maxDist) continue;
        const nm = stripMarkup(n.name || '');
        if (!nm) continue;
        let score = 0;
        const reasonParts = [];
        if (n.isKeystone === true) { score += BONUS_KEYSTONE; reasonParts.push('кейстоун'); }
        else if (n.isNotable === true) { score += BONUS_NOTABLE; reasonParts.push('заметная нода'); }
        const prefix = ascPrefix(n);
        if (prefix && prefix.toLowerCase() === clsLower) {
          score += BONUS_ASC_CLASS;
          reasonParts.push(`восхождение ${ascNameById.get(n.ascendancyId) || n.ascendancyId}`);
        } else if (twinName && prefix && prefix.toLowerCase() === String(twinName).toLowerCase()) {
          score += BONUS_ASC_CLASS;
          reasonParts.push(`восхождение ${ascNameById.get(n.ascendancyId) || n.ascendancyId} (класс ${prefix})`);
        } else if (attrStart.get(key) === startKey) {
          score += BONUS_ZONE;
          reasonParts.push(`зона класса ${cls.name}`);
        } else {
          reasonParts.push('общая зона дерева');
        }
        if (onPath.has(key)) {
          score += BONUS_ON_PATH;
          reasonParts.push(`на пути к «${onPath.get(key)}»`);
        }
        score -= STEP_PENALTY * d;
        reasonParts.push(`${d} шагов от старта`);
        cands.push({ key, score, d, n, name: nm, reason: reasonParts.join(', ') });
      }
      return cands;
    };

    let cands = collect(MAX_DIST);
    if (cands.length < TOP_N) {
      warnings.push(`класс ${cls.name}: в окне ${MAX_DIST} шагов меньше ${TOP_N} кандидатов — окно снято`);
      cands = collect(Infinity);
    }
    cands.sort((a, b) => b.score - a.score || a.d - b.d || cmpId(a.key, b.key));

    const recommendations = cands.slice(0, TOP_N).map((c) => ({
      nodeId: c.key,
      name: c.name,
      isNotable: c.n.isNotable === true,
      isKeystone: c.n.isKeystone === true,
      x: c.n.x,
      y: c.n.y,
      stats: shortStats(c.n),
      distance: c.d,
      reason: c.reason,
    }));

    // --- Порядок нод восхождений класса ---
    const ascendancy = {};
    for (const asc of cls.ascendancies || []) {
      const startK = ascStartByKey.get(asc.id);
      if (!startK) {
        warnings.push(`ascendancy ${asc.id} (${asc.name}): нет start-ноды в экспорте — пропущено`);
        continue;
      }
      // BFS в пределах группы восхождения (только ноды с этим ascendancyId).
      const dist2 = new Map([[startK, 0]]);
      const queue = [startK];
      while (queue.length) {
        const cur = queue.shift();
        const cn = nodes[cur];
        if (!cn) continue;
        for (const nb of [...(cn.out || []), ...(cn.in || [])]) {
          if (dist2.has(nb)) continue;
          const nn = nodes[nb];
          if (!nn || nn.ascendancyId !== asc.id) continue;
          dist2.set(nb, dist2.get(cur) + 1);
          queue.push(nb);
        }
      }
      const total = ascIdCounts.get(asc.id) || 0;
      if (dist2.size < total) {
        warnings.push(`ascendancy ${asc.id} (${asc.name}): BFS покрыл ${dist2.size} из ${total} нод группы`);
      }
      const orderEntries = [...dist2.entries()].map(([key, dd]) => ({ key, dd }));
      orderEntries.sort((a, b) =>
        a.dd - b.dd ||
        (nodes[a.key].orbit ?? 0) - (nodes[b.key].orbit ?? 0) ||
        (nodes[a.key].orbitIndex ?? 0) - (nodes[b.key].orbitIndex ?? 0) ||
        cmpId(a.key, b.key),
      );
      ascendancy[asc.id] = {
        name: asc.name,
        order: orderEntries.map(({ key, dd }) => {
          // У четырёх восхождений (Ranger2, Duelist3, Shadow3, Druid3) колесо полностью
          // анонимное (пустые name/icon) и имя восхождения в classes[] — null;
          // для них даём синтетическую метку по орбите.
          const nn = nodes[key];
          const rawName = stripMarkup(nn.name || '');
          const label = rawName || asc.name ||
            `${asc.id} (orbit ${nn.orbit ?? '?'}, index ${nn.orbitIndex ?? '?'})`;
          return { nodeId: key, name: label, distance: dd };
        }),
      };
    }
    if (!(cls.ascendancies || []).length) {
      warnings.push(`класс ${cls.name}: ascendancies пуст в classes[] — порядок восхождений не выдан`);
    }

    outClasses.push({
      classId: i + 1,
      className: cls.name,
      startNodes: [startKey],
      recommendations,
      ascendancy,
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    source: 'data/poe2-skilltree-export.json',
    classes: outClasses,
    warnings,
  };
}

function main() {
  let data;
  try {
    data = JSON.parse(readFileSync(RAW_PATH, 'utf8'));
  } catch (err) {
    console.error(`Не удалось прочитать ${RAW_PATH}: ${err.message}`);
    console.error('Сначала выполните npm run extract (скачивание экспорта GGG).');
    process.exit(1);
  }
  const result = generate(data);
  // В файл пишем ровно контракт { generatedAt, source, classes }; предупреждения — только в консоль.
  const { warnings, ...fileObj } = result;
  writeFileSync(OUT_PATH, JSON.stringify(fileObj, null, 2));

  console.log(`node-hints.json записан: ${OUT_PATH}`);
  for (const w of warnings) console.warn(`Предупреждение: ${w}`);
  for (const c of result.classes) {
    const top = c.recommendations[0];
    const ascCount = Object.keys(c.ascendancy).length;
    console.log(
      `  ${String(c.classId).padStart(2)} ${c.className.padEnd(10)} старт=${c.startNodes[0]} ` +
      `recs=${c.recommendations.length} asc=${ascCount} top1=${top ? `${top.name} (d=${top.distance})` : '-'}`,
    );
  }
  const bytes = readFileSync(OUT_PATH).length;
  console.log(`Размер: ${(bytes / 1024).toFixed(1)} KiB, классов: ${result.classes.length}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();