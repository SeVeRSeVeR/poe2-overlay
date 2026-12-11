// Чистая логика подготовки данных рендера (без DOM) — используется app.js и smoke-проверками.

// Ориентация: координаты x/y из data.json рисуются как есть (в SVG ось y направлена вниз).
// Раскладка радиальная вокруг центра (0,0): при такой ориентации Witch/Templar/Shadow сверху,
// Marauder/Ranger/Duelist снизу — как на дереве в игре. Выбранная ориентация зафиксирована здесь.

export const TYPE_STYLES = {
  normal:          { r: 4,  fill: '#64748b' },
  notable:         { r: 7,  fill: '#b8912f' },
  keystone:        { r: 12, fill: '#ffd24a' },
  mastery:         { r: 8,  fill: '#9d4edd' },
  jewelSocket:     { r: 6,  fill: '#38bdf8' },
  classStart:      { r: 14, fill: '#e2e8f0' },
  ascendancyStart: { r: 11, fill: '#e2e8f0' },
  image:           { r: 2,  fill: '#334155' },
};

export const CLASS_COLORS = {
  Marauder: '#c0392b',
  Witch: '#8e44ad',
  Ranger: '#27ae60',
  Duelist: '#d4ac0d',
  Shadow: '#5d6d7e',
  Templar: '#f2f3f4',
  Warrior: '#e74c3c',
  Sorceress: '#2e86de',
  Huntress: '#16a085',
  Mercenary: '#e67e22',
  Monk: '#00b8d4',
  Druid: '#7cb342',
};

export function nodeFill(node) {
  const style = TYPE_STYLES[node.type] || TYPE_STYLES.normal;
  if ((node.type === 'classStart' || node.type === 'ascendancyStart') && node.className) {
    return CLASS_COLORS[node.className] || style.fill;
  }
  return style.fill;
}

// Собирает модель рендера: ноды с кругами, связи из out[], габариты.
// Ноды без валидных координат и связи на несуществующие id отбрасываются.
export function buildRenderModel(tree) {
  const rawNodes = (tree.nodes || []).filter(
    (n) => Number.isFinite(n.x) && Number.isFinite(n.y),
  );
  const byId = new Map();
  const nodes = [];
  for (const n of rawNodes) {
    const style = TYPE_STYLES[n.type] || TYPE_STYLES.normal;
    const rn = {
      id: String(n.key), // связи ссылаются на key
      x: n.x,
      y: n.y,
      r: style.r,
      fill: nodeFill(n),
      type: n.type,
      ref: n,
    };
    nodes.push(rn);
    byId.set(rn.id, rn);
  }

  const edges = [];
  for (const n of rawNodes) {
    if (n.hideConnection === true) continue;
    for (const outId of n.out || []) {
      const to = byId.get(String(outId));
      const from = byId.get(String(n.key));
      if (!to || !from) continue; // связь на исключённый/несуществующий нод (например, root)
      edges.push({ x1: from.x, y1: from.y, x2: to.x, y2: to.y });
    }
  }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of nodes) {
    if (n.x < minX) minX = n.x;
    if (n.x > maxX) maxX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.y > maxY) maxY = n.y;
  }

  return {
    nodes,
    edges,
    byId,
    bounds: {
      minX, minY, maxX, maxY,
      width: maxX - minX,
      height: maxY - minY,
    },
  };
}