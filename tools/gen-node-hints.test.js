// Тест генератора подсказок «следующие ноды».
// Запуск: npm run test-hints  (node --test tools/gen-node-hints.test.js)
//
// Тест сам запускает генератор (пересоздаёт data/node-hints.json), затем проверяет файл:
// 1. JSON валиден, верхний уровень { generatedAt, source, classes }, классов 12.
// 2. Стартовая нода каждого класса существует и реально является classStart этого класса.
// 3. Топ рекомендаций непустой (1..15) для каждого класса; все nodeId существуют в nodes;
//    distance >= 1 и равен неориентированному BFS-расстоянию от старта (пересчёт здесь же);
//    поля name/isNotable/isKeystone/x/y/stats/reason согласованы с экспортом; дубликаты запрещены.
// 4. Порядок восхождений: для каждого объявленного восхождения с start-нодой — имя совпадает,
//    order непустой, начинается со start-ноды (distance 0), все nodeId группы восхождения,
//    расстояния неубывают.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { bfsUndirected, stripMarkup } from './gen-node-hints.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW_PATH = path.join(ROOT, 'data', 'poe2-skilltree-export.json');
const HINTS_PATH = path.join(ROOT, 'data', 'node-hints.json');

// Пересоздаём подсказки из свежего экспорта — файл на диске всегда актуален для теста.
execFileSync(process.execPath, [path.join(ROOT, 'tools', 'gen-node-hints.js')], {
  cwd: ROOT,
  stdio: 'pipe',
});

const raw = JSON.parse(readFileSync(RAW_PATH, 'utf8'));
const hints = JSON.parse(readFileSync(HINTS_PATH, 'utf8'));
const nodes = raw.nodes;

test('верхний уровень: generatedAt, source, classes (12)', () => {
  assert.equal(typeof hints.generatedAt, 'string');
  assert.ok(!Number.isNaN(Date.parse(hints.generatedAt)), 'generatedAt должен быть ISO-датой');
  assert.equal(typeof hints.source, 'string');
  assert.ok(Array.isArray(hints.classes));
  assert.equal(hints.classes.length, 12, 'ожидаем 12 классов');
  // Контракт: никаких лишних ключей верхнего уровня.
  assert.deepEqual(Object.keys(hints).sort(), ['classes', 'generatedAt', 'source']);
});

test('классы: classId/className/startNodes соответствуют экспорту', () => {
  for (let i = 0; i < 12; i += 1) {
    const c = hints.classes[i];
    const rawCls = raw.classes[i];
    assert.equal(c.classId, i + 1);
    assert.equal(c.className, rawCls.name);
    assert.ok(Array.isArray(c.startNodes) && c.startNodes.length >= 1, `${c.className}: startNodes непустой`);
    for (const key of c.startNodes) {
      const n = nodes[key];
      assert.ok(n, `${c.className}: стартовый nodeId ${key} существует в nodes`);
      assert.ok(Array.isArray(n.classStartIndex), `${c.className}: нода ${key} — classStart`);
      assert.ok(
        n.classStartIndex.includes(i),
        `${c.className}: classStartIndex ${key}=[${n.classStartIndex}] должен содержать индекс ${i}`,
      );
    }
  }
});

test('рекомендации: непустой топ, валидные nodeId, distance >= 1 и равен BFS от старта', () => {
  for (const c of hints.classes) {
    assert.ok(Array.isArray(c.recommendations), `${c.className}: recommendations — массив`);
    assert.ok(c.recommendations.length >= 1, `${c.className}: топ рекомендаций непустой`);
    assert.ok(c.recommendations.length <= 15, `${c.className}: не больше топ-15`);

    const startKey = c.startNodes[0];
    const { dist } = bfsUndirected(nodes, startKey);
    const seen = new Set();
    for (const r of c.recommendations) {
      const tag = `${c.className}/${r.nodeId}`;
      assert.ok(!seen.has(r.nodeId), `${tag}: дубликат nodeId в рекомендациях`);
      seen.add(r.nodeId);

      const n = nodes[r.nodeId];
      assert.ok(n, `${tag}: nodeId существует в nodes`);
      assert.notEqual(r.nodeId, startKey, `${tag}: рекомендация — не сама стартовая нода`);

      assert.ok(Number.isInteger(r.distance) && r.distance >= 1, `${tag}: distance >= 1`);
      const bfsD = dist.get(r.nodeId);
      assert.equal(r.distance, bfsD, `${tag}: distance равен неориентированному BFS от старта`);

      assert.equal(typeof r.name, 'string');
      assert.ok(r.name.length > 0, `${tag}: name непустой`);
      assert.equal(r.name, stripMarkup(n.name || ''), `${tag}: name совпадает с экспортом (без разметки)`);
      assert.equal(r.isNotable, n.isNotable === true, `${tag}: isNotable согласован`);
      assert.equal(r.isKeystone, n.isKeystone === true, `${tag}: isKeystone согласован`);
      assert.equal(r.x, n.x, `${tag}: x совпадает`);
      assert.equal(r.y, n.y, `${tag}: y совпадает`);
      assert.equal(typeof r.stats, 'string', `${tag}: stats — строка`);
      assert.ok(typeof r.reason === 'string' && r.reason.length > 0, `${tag}: reason непустая строка`);
    }
  }
});

test('восхождения: имя, order от start-ноды, nodeId только своей группы, расстояния не убывают', () => {
  for (let i = 0; i < 12; i += 1) {
    const c = hints.classes[i];
    const rawCls = raw.classes[i];
    assert.equal(typeof c.ascendancy, 'object');
    for (const asc of rawCls.ascendancies || []) {
      // Start-нода восхождения в экспорте: isAscendancyStart с этим ascendancyId.
      const startEntry = Object.entries(nodes).find(
        ([key, n]) => n.isAscendancyStart === true && n.ascendancyId === asc.id,
      );
      if (!startEntry) continue; // например, Witch3b — объявлен в classes[], нод нет
      const [startKey] = startEntry;
      const got = c.ascendancy[asc.id];
      assert.ok(got, `${c.className}: восхождение ${asc.id} присутствует в выводе`);
      assert.equal(got.name, asc.name, `${c.className}/${asc.id}: имя восхождения`);
      assert.ok(Array.isArray(got.order) && got.order.length >= 2, `${c.className}/${asc.id}: order непустой`);

      assert.equal(got.order[0].nodeId, startKey, `${c.className}/${asc.id}: order начинается со start-ноды`);
      assert.equal(got.order[0].distance, 0);

      let prevDist = 0;
      for (const entry of got.order) {
        const n = nodes[entry.nodeId];
        assert.ok(n, `${c.className}/${asc.id}: nodeId ${entry.nodeId} существует`);
        assert.equal(n.ascendancyId, asc.id, `${c.className}/${asc.id}: нода ${entry.nodeId} из своей группы`);
        assert.ok(Number.isInteger(entry.distance) && entry.distance >= prevDist,
          `${c.className}/${asc.id}: расстояния не убывают`);
        assert.equal(typeof entry.name, 'string');
        prevDist = entry.distance;
      }
      // Все ноды группы попали в порядок.
      const total = Object.values(nodes).filter((n) => n.ascendancyId === asc.id).length;
      assert.equal(got.order.length, total, `${c.className}/${asc.id}: в порядке все ноды группы (${total})`);
    }
  }
});