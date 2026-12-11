// Декод кода билда PoE2 — официальный формат GGG skill tree (pathofexile.com/passive-skill-tree).
// Эталон (только для чтения): vendor/pob2/src/Classes/PassiveSpec.lua, DecodeURL/EncodeURL.
// Формат (big-endian); эталон: PassiveSpec.lua DecodeURL, nodesStart = ver >= 4 and 8 or 7:
//   [0..3] uint32 версия (принимаем 4..6, >6 — ошибка)
//   [4]    uint8 classId — 1-based индекс в classes tree.json
//   [5]    uint8 возвышение (ver>=4): биты 0-1 primary (0-3), биты 2-3 secondary
//   ver>=5: [6] uint8 count обычных нодов, далее count × uint16 id (= key в tree.json)
//   ver=4:  [6] зарезервированный байт, ноды с 7-го индекса (8-й байт) до конца буфера
//   ver>=5: cluster-секция (uint8 count + count × uint16; id+65536 — jewel-ноды) — пропускаем
//   ver=6:  mastery-секция (uint8 count + count × 4 байта: effectId uint16, nodeId uint16);
//           nodeId — key нода, добавляем в keys

const DEFAULT_TREE_VERSION = '1_0'; // наш data.json эпохи 1.0

export function parseTreeCode(input, treeJson) {
  if (typeof input !== 'string' || !input.trim()) throw new Error('Пустой код билда');
  const rawInput = input.trim();

  // Версия дерева из URL-пути (напр. /tree/1.4.0/...); если нет — assumed 1_0.
  let treeVersion = DEFAULT_TREE_VERSION;
  const vm = /tree\/(\d+)\.(\d+)\.(\d+)\//.exec(rawInput);
  if (vm) treeVersion = `${vm[1]}_${vm[2]}`;

  // Если вход — URL, отбрасываем всё до последнего '/' (Lua: gsub("^.+/","")).
  let text = rawInput;
  const slash = text.lastIndexOf('/');
  if (slash !== -1) text = text.slice(slash + 1);

  let binary;
  try {
    binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  } catch {
    throw new Error('Некорректный код билда: не base64');
  }
  const len = binary.length;
  if (len < 6) throw new Error('Некорректный код билда: слишком короткий');

  const byte = (i) => binary.charCodeAt(i);
  const u16 = (i) => (byte(i) << 8) | byte(i + 1);

  const version = (byte(0) << 24) | (byte(1) << 16) | (byte(2) << 8) | byte(3);
  if (version > 6) throw new Error(`Неизвестная версия кода билда: ${version} (поддерживаются 4-6)`);
  if (version < 4) throw new Error(`Версия кода билда ${version} не поддерживается (нужна 4-6)`);

  const classId = byte(4);
  const ascendByte = version >= 4 ? byte(5) : 0;
  const ascendClassId = ascendByte & 3;
  const secondaryAscendClassId = (ascendByte & 12) >> 2;

  if (version >= 5 && len < 7) throw new Error('Обрезанный код: нет байта count нодов');

  const keys = [];
  let pos;
  if (version >= 5) {
    const count = byte(6);
    if (7 + count * 2 > len) throw new Error('Код оборван: список нодов');
    pos = 7;
    for (let i = 0; i < count; i++) keys.push(String(u16(pos + i * 2)));
    pos += count * 2;

    // cluster-секция: jewel-ноды (id+65536) — в нашем дереве их нет, просто пропускаем байты
    if (pos >= len) throw new Error('Код оборван: cluster-секция');
    const clusterCount = byte(pos);
    pos += 1 + clusterCount * 2;
    if (pos > len) throw new Error('Код оборван: cluster-ноды');
  } else {
    // ver=4: [6] — зарезервированный байт; ноды с 8-го байта (0-based 7) до конца буфера
    pos = 7;
    const count = Math.floor((len - pos) / 2);
    for (let i = 0; i < count; i++) keys.push(String(u16(pos + i * 2)));
    pos += count * 2;
  }

  if (version >= 6 && pos < len) {
    const masteryCount = byte(pos);
    pos += 1;
    if (pos + masteryCount * 4 > len) throw new Error('Код оборван: mastery-секция');
    for (let i = 0; i < masteryCount; i++) {
      keys.push(String(u16(pos + 2 + i * 4))); // nodeId — второй uint16 записи
    }
  }

  let unknownCount = 0;
  if (treeJson) {
    const byKey = new Set((treeJson.nodes || []).map((n) => String(n.key)));
    for (const k of keys) if (!byKey.has(k)) unknownCount++;
  }

  return { version, classId, ascendClassId, secondaryAscendClassId, keys, unknownCount, treeVersion };
}