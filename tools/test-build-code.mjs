// Тесты декодера кода билда: node tools/test-build-code.mjs (npm test).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTreeCode } from '../src/renderer/build-code.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let passed = 0;
let failed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL ${name}: ${err.message}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// Синтетический код по спецификации: версия uint32 BE, classId, байт возвышения,
// (ver>=5) count + id uint16 BE, cluster-секция, (ver=6) mastery-секция.
function encodeCode({ version, classId, ascendByte, nodeIds, clusterIds = [], mastery = [] }) {
  const parts = [];
  const head = Buffer.alloc(version >= 5 ? 7 : 6);
  head.writeUInt32BE(version, 0);
  head.writeUInt8(classId, 4);
  if (version >= 4) head.writeUInt8(ascendByte, 5);
  if (version >= 5) head.writeUInt8(nodeIds.length, 6);
  parts.push(head);

  const ids = Buffer.alloc(nodeIds.length * 2);
  nodeIds.forEach((id, i) => ids.writeUInt16BE(id, i * 2));
  parts.push(ids);

  if (version >= 5) {
    const cluster = Buffer.alloc(1 + clusterIds.length * 2);
    cluster.writeUInt8(clusterIds.length, 0);
    clusterIds.forEach((id, i) => cluster.writeUInt16BE(id, 1 + i * 2));
    parts.push(cluster);

    if (version >= 6) {
      const m = Buffer.alloc(1 + mastery.length * 4);
      m.writeUInt8(mastery.length, 0);
      mastery.forEach(([effectId, nodeId], i) => {
        m.writeUInt16BE(effectId, 1 + i * 4);
        m.writeUInt16BE(nodeId, 3 + i * 4);
      });
      parts.push(m);
    }
  }
  return Buffer.concat(parts).toString('base64').replaceAll('+', '-').replaceAll('/', '_');
}

const fakeTree = { nodes: [{ key: '4' }, { key: '1913' }, { key: '3936' }] };

check('ver=6: базовый декод', () => {
  const code = encodeCode({ version: 6, classId: 1, ascendByte: 0b10, nodeIds: [4, 1913, 3936] });
  const r = parseTreeCode(code, fakeTree);
  assert(r.version === 6, `version=${r.version}`);
  assert(r.classId === 1, `classId=${r.classId}`);
  assert(r.ascendClassId === 2, `ascendClassId=${r.ascendClassId}`);
  assert(JSON.stringify(r.keys) === JSON.stringify(['4', '1913', '3936']), `keys=${r.keys}`);
  assert(r.unknownCount === 0, `unknown=${r.unknownCount}`);
  assert(r.treeVersion === '1_0', `treeVersion=${r.treeVersion}`);
});

check('ver=6: cluster и mastery-секции', () => {
  // cluster-ноды пропускаются целиком, mastery nodeId 1913 добавляется в keys
  const code = encodeCode({
    version: 6, classId: 2, ascendByte: 0, nodeIds: [4],
    clusterIds: [7], mastery: [[555, 1913]],
  });
  const r = parseTreeCode(code, fakeTree);
  assert(JSON.stringify([...new Set(r.keys)].sort()) === JSON.stringify(['1913', '4']), `keys=${r.keys}`);
});

// ver=4 собирается ВРУЧНУЮ по спецификации (не через encodeCode, чтобы тест не повторял
// ошибки парсера): [1-4] ver uint32 BE, [5] classId, [6] ascend-байт, [7] зарезервированный,
// далее id uint16 BE до конца буфера (Lua DecodeURL: nodesStart = 8 для ver >= 4).
check('ver=4: ноды с 8-го байта (7-й зарезервирован), до конца буфера', () => {
  const b = Buffer.alloc(7 + 2 * 2);
  b.writeUInt32BE(4, 0);
  b.writeUInt8(3, 4);    // classId
  b.writeUInt8(0b11, 5); // ascend: primary=3, secondary=0
  b.writeUInt8(0, 6);    // зарезервированный байт
  b.writeUInt16BE(4, 7);
  b.writeUInt16BE(1913, 9);
  const code = b.toString('base64').replaceAll('+', '-').replaceAll('/', '_');
  const r = parseTreeCode(code, fakeTree);
  assert(r.version === 4, `version=${r.version}`);
  assert(r.classId === 3, `classId=${r.classId}`);
  assert(r.ascendClassId === 3, `ascendClassId=${r.ascendClassId}`);
  assert(JSON.stringify(r.keys) === JSON.stringify(['4', '1913']), `keys=${r.keys}`);
});

check('ver=5: cluster-секция без mastery-секции', () => {
  const code = encodeCode({ version: 5, classId: 2, ascendByte: 0, nodeIds: [4, 1913], clusterIds: [7] });
  const r = parseTreeCode(code, fakeTree);
  assert(r.version === 5, `version=${r.version}`);
  assert(r.secondaryAscendClassId === 0, `secondary=${r.secondaryAscendClassId}`);
  assert(JSON.stringify(r.keys) === JSON.stringify(['4', '1913']), `keys=${r.keys}`);
  assert(r.unknownCount === 0, `unknown=${r.unknownCount}`);
});

check('golden: ver=6 полный результат', () => {
  const code = encodeCode({ version: 6, classId: 1, ascendByte: 0b10, nodeIds: [4, 1913, 3936] });
  const r = parseTreeCode(code, fakeTree);
  assert(r.version === 6, `version=${r.version}`);
  assert(r.classId === 1, `classId=${r.classId}`);
  assert(r.ascendClassId === 2, `ascendClassId=${r.ascendClassId}`);
  assert(r.secondaryAscendClassId === 0, `secondary=${r.secondaryAscendClassId}`);
  assert(JSON.stringify(r.keys) === JSON.stringify(['4', '1913', '3936']), `keys=${r.keys}`);
  assert(r.unknownCount === 0, `unknown=${r.unknownCount}`);
  assert(r.treeVersion === '1_0', `treeVersion=${r.treeVersion}`);

  // биты 2-3 — secondary ascendance
  const code2 = encodeCode({ version: 6, classId: 1, ascendByte: 0b0100, nodeIds: [4] });
  const r2 = parseTreeCode(code2, fakeTree);
  assert(r2.ascendClassId === 0, `ascendClassId=${r2.ascendClassId}`);
  assert(r2.secondaryAscendClassId === 1, `secondary=${r2.secondaryAscendClassId}`);
});

check('М1: 6-байтный вход при ver>=5 — ошибка, а не тихий проход', () => {
  const b = Buffer.alloc(6);
  b.writeUInt32BE(6, 0);
  b.writeUInt8(1, 4);
  b.writeUInt8(0, 5);
  const code = b.toString('base64').replaceAll('+', '-').replaceAll('/', '_');
  let threw = false;
  try { parseTreeCode(code, fakeTree); } catch { threw = true; }
  assert(threw, 'ожидался throw для 6-байтного кода');
});

check('unknownCount считает неизвестные id', () => {
  const code = encodeCode({ version: 6, classId: 1, ascendByte: 0, nodeIds: [4, 12345] }); // 12345 нет в fakeTree
  const r = parseTreeCode(code, fakeTree);
  assert(r.unknownCount === 1, `unknown=${r.unknownCount}`);
});

check('URL с префиксом парсится как голый код', () => {
  const code = encodeCode({ version: 6, classId: 1, ascendByte: 0, nodeIds: [4, 1913, 3936] });
  const url = `https://www.pathofexile.com/passive-skill-tree/${code}`;
  const a = parseTreeCode(code, fakeTree);
  const b = parseTreeCode(url, fakeTree);
  assert(JSON.stringify(a.keys) === JSON.stringify(b.keys), 'keys mismatch');
  assert(b.classId === a.classId && b.version === a.version, 'meta mismatch');
});

check('версия дерева из URL-пути', () => {
  const code = encodeCode({ version: 6, classId: 1, ascendByte: 0, nodeIds: [4] });
  const r = parseTreeCode(`https://www.pathofexile.com/passive-skill-tree/tree/1.4.0/${code}`, fakeTree);
  assert(r.treeVersion === '1_4', `treeVersion=${r.treeVersion}`);
});

check('битый вход — ошибка без падения', () => {
  let threw = 0;
  for (const bad of ['!!!', '', '   ', 'AAAA', 'AQID']) {
    try { parseTreeCode(bad, fakeTree); } catch { threw += 1; }
  }
  assert(threw === 5, `ожидался throw на всех 5 входах, было ${threw}`);
});

check('версия > 6 — ошибка', () => {
  const code = encodeCode({ version: 7, classId: 1, ascendByte: 0, nodeIds: [4] });
  let threw = false;
  try { parseTreeCode(code, fakeTree); } catch { threw = true; }
  assert(threw, 'ожидался throw для версии 7');
});

check('обрезанный код — ошибка, а не зависание', () => {
  const code = encodeCode({ version: 6, classId: 1, ascendByte: 0, nodeIds: [4, 1913, 3936] });
  let threw = false;
  try { parseTreeCode(code.slice(0, code.length - 10), fakeTree); } catch { threw = true; }
  assert(threw, 'ожидался throw для обрезанного кода');
});

check('реальные key из data/tree.json — unknownCount 0', () => {
  const tree = JSON.parse(readFileSync(path.join(ROOT, 'data', 'tree.json'), 'utf8'));
  const keys = tree.nodes.filter((n) => n.type === 'normal').slice(0, 50).map((n) => Number(n.key));
  const code = encodeCode({ version: 6, classId: 1, ascendByte: 0, nodeIds: keys });
  const r = parseTreeCode(code, tree);
  assert(r.unknownCount === 0, `unknown=${r.unknownCount}`);
  assert(r.keys.length === 50, `keys=${r.keys.length}`);
});

console.log(`\nИтого: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);