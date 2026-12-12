// Проверка покрытия глоссария строками данных дерева PoE2 (TreeData/<ver>/tree.lua)
// Использование: node tools/check-glossary-coverage.js [ver]
const fs = require('fs');
const path = require('path');
const ver = process.argv[2] || '1_0';
const root = path.join(__dirname, '..');
const g = JSON.parse(fs.readFileSync(path.join(root, 'data', 'glossary.json'), 'utf8'));
const src = fs.readFileSync(path.join(root, 'pob2-ru', 'src', 'TreeData', ver, 'tree.lua'), 'utf8');
// classes-таблица из сгенерированного глоссария (в glossary.json её нет)
const luaGloss = fs.readFileSync(path.join(root, 'pob2-ru', 'src', 'Modules', 'Lang_ru_glossary.lua'), 'utf8');
const classesBlock = luaGloss.match(/classes = \{([\s\S]*?)\n  \}/);
g.classes = g.classes || { };
if (classesBlock) {
  for (const m of classesBlock[1].matchAll(/\["((?:[^"\\]|\\.)*)"\] = "((?:[^"\\]|\\.)*)"/g)) {
    g.classes[JSON.parse('"' + m[1] + '"')] = JSON.parse('"' + m[2] + '"');
  }
}

const re = /\[\d+\]="((?:[^"\\]|\\.)*)"/g;
let m;
const set = new Set();
while ((m = re.exec(src))) set.add(JSON.parse('"' + m[1] + '"'));
const stats = [...set].filter(s => s.trim() !== '' && !s.endsWith('.png'));

let cov = 0;
const miss = [];
const ATTR = { Strength: 1, Dexterity: 1, Intelligence: 1 };
for (const s of stats) {
  if (g.stats && g.stats[s]) cov++;
  else {
    const skill = s.match(/^Grants Skill: (.+)$/);
    const attrib = s.match(/^\+\d+ to ([A-Za-z]+)$/);
    if (skill && (g.stats["Grants Skill: <underline>{" + skill[1] + "}"] || (g.nodes && g.nodes[skill[1]]) || (g.keywords && g.keywords[skill[1]]))) cov++;
    else if (attrib && ATTR[attrib[1]]) cov++;
    else miss.push(s);
  }
}
console.log(`ver=${ver} unique stats strings: ${stats.length}, covered: ${cov}, missing: ${miss.length}`);
console.log('missing sample:');
console.log(miss.slice(0, 15).join('\n'));

// имена нод
const nameRe = /name="((?:[^"\\]|\\.)*)"/g;
const names = new Set();
while ((m = nameRe.exec(src))) names.add(JSON.parse('"' + m[1] + '"'));
let ncov = 0;
const nmiss = [];
for (const n of names) {
  if ((g.nodes && g.nodes[n]) || (g.classes && g.classes[n])) ncov++;
  else nmiss.push(n);
}
console.log(`unique names: ${names.size}, covered: ${ncov}, missing: ${nmiss.length}`);
console.log('missing names sample:');
console.log(nmiss.slice(0, 15).join('\n'));