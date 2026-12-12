// Оценка предмета из буфера обмена PoE2 + упрощённый маркет-поиск (official trade2 API).
//
// ToS GGG: буфер обмена — разрешённый источник (память процесса игры не читаем).
// По умолчанию хоткей только ЧИТАЕТ буфер как есть (пользователь сам нажал Ctrl+C в игре).
// Канал перехвата: Ctrl+C в PoE2 копирует предмет КАК ТЕКСТ PoB-подобного формата
// (первая строка — имя, далее Rarity/Item Class/Item Level, аффиксы, requirements, sockets).
// Подтверждение: форум GGG view-thread/3860465 — see docs/findings-2026-12-12.md §16.

import { readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GLOSSARY_JSON = path.join(__dirname, '..', 'data', 'glossary.json');

// --- Настройки ---
// Отдельного settings-механизма у оверлея нет (настройки билда живут в localStorage renderer-а),
// поэтому параметры — константы этого модуля. Изменить режим: MARKET_SEND_COPY = true.
export const MARKET_HOTKEY = 'CommandOrControl+Alt+E';
// true — перед чтением буфера оверлей сам отправляет Ctrl+C в активное окно игры
// (PowerShell SendKeys; допустимо как эквивалент нажатия пользователя).
export const MARKET_SEND_COPY = false;
const SEND_COPY_DELAY_MS = 300;

export const TRADE_SITE_ROOT = 'https://www.pathofexile.com/trade2/';
const TRADE_API_ROOT = 'https://www.pathofexile.com/';
// Realm PoE2 в trade API — "poe2" (M.realm в pob2-ru/src/Modules/MarketEstimate.lua);
// в URL лига всегда идёт с сегментом realm (buildUrl в TradeQueryRequests.lua).
const TRADE_REALM = 'poe2';
const FETCH_LIMIT = 10;
const REQUEST_TIMEOUT_MS = 15000;
const REQUEST_HEADERS = {
  'Content-Type': 'application/json',
  'User-Agent': 'poe2-overlay/0.3 (personal tool)',
};

// Служебные ключи текстового блока предмета — не считаются аффиксами.
const SERVICE_KEYS = new Set([
  'rarity', 'item class', 'item level', 'quality', 'sockets', 'links',
  'corrupted', 'mirrored', 'stack size', 'notes', 'has alt variant',
  'has cultivated variant', 'influenced', 'expanded from', 'limited to',
]);

function loadGlossaryStats() {
  try {
    const glossary = JSON.parse(readFileSync(GLOSSARY_JSON, 'utf8'));
    return glossary.stats && typeof glossary.stats === 'object' ? glossary.stats : {};
  } catch {
    return {};
  }
}

// exact-сопоставление аффикса с glosary.stats; нет ключа — только EN-строка.
let glossaryStats = null;
function translateMod(text) {
  if (!glossaryStats) glossaryStats = loadGlossaryStats();
  return glossaryStats[text] || null;
}

const isSeparator = (line) => /^\s*-+\s*$/.test(line);
const keyOf = (line) => {
  const m = line.match(/^([A-Za-z][A-Za-z ]*):\s/);
  return m ? m[1].toLowerCase() : null;
};

// Разбор текстового блока предмета из буфера обмена PoE2 (формат как в PoB-экспорте).
// ok=false — если нет ни "Rarity:", ни "Item Class:" (текст не похож на блок предмета).
export function parseClipboard(text) {
  const raw = typeof text === 'string' ? text : '';
  const lines = raw.split(/\r?\n/);

  const item = {
    ok: false,
    raw,
    name: '',
    baseType: '',
    rarity: '',
    itemClass: '',
    itemLevel: null,
    quality: null,
    sockets: '',
    links: '',
    corrupted: false,
    mirrored: false,
    requirements: [], // [{name, value}]
    mods: [], // [{text, ru}] — ru заполняется exact-ключом glossary.stats
  };

  const hasRarity = lines.some((l) => /^Rarity:\s*\S/.test(l));
  const hasItemClass = lines.some((l) => /^Item Class:\s*\S/.test(l));
  if (!hasRarity && !hasItemClass) {
    return item; // не похоже на PoE-блок — ok остаётся false
  }
  item.ok = true;

  // Раскладка реального буфера PoE2: заголовок (имя, базовый тип) до первого разделителя
  // "--------", после него — статусы. До первого разделителя строки идут в name/baseType.
  let headerOpen = true;
  let inRequirements = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) { inRequirements = false; continue; }
    if (isSeparator(trimmed)) { headerOpen = false; inRequirements = false; continue; }

    const rarityMatch = trimmed.match(/^Rarity:\s*(.+)$/);
    if (rarityMatch) { item.rarity = rarityMatch[1].trim(); inRequirements = false; continue; }
    const classMatch = trimmed.match(/^Item Class:\s*(.+)$/);
    if (classMatch) { item.itemClass = classMatch[1].trim(); inRequirements = false; continue; }
    const ilvlMatch = trimmed.match(/^Item Level:\s*(\d+)/);
    if (ilvlMatch) { item.itemLevel = Number(ilvlMatch[1]); inRequirements = false; continue; }
    const qualityMatch = trimmed.match(/^Quality:\s*\+?(\d+)%?/);
    if (qualityMatch) { item.quality = Number(qualityMatch[1]); inRequirements = false; continue; }
    const socketsMatch = trimmed.match(/^Sockets:\s*(.+)$/);
    if (socketsMatch) { item.sockets = socketsMatch[1].trim(); inRequirements = false; continue; }
    const linksMatch = trimmed.match(/^Links:\s*(.+)$/);
    if (linksMatch) { item.links = linksMatch[1].trim(); inRequirements = false; continue; }
    if (/^Corrupted\b/.test(trimmed)) { item.corrupted = true; inRequirements = false; continue; }
    if (/^Mirrored\b/.test(trimmed)) { item.mirrored = true; inRequirements = false; continue; }
    if (/^Requirements:\s*$/.test(trimmed)) { inRequirements = true; continue; }

    if (inRequirements) {
      const reqMatch = trimmed.match(/^([A-Za-z][A-Za-z ]*):\s*(.+)$/);
      if (reqMatch) {
        item.requirements.push({ name: reqMatch[1].trim(), value: reqMatch[2].trim() });
        continue;
      }
      inRequirements = false; // конец блока requirements
    }

    const key = keyOf(trimmed);
    if (key && SERVICE_KEYS.has(key)) { inRequirements = false; continue; }
    if (headerOpen && !item.name) { item.name = trimmed; continue; } // первая строка — имя
    if (headerOpen && !item.baseType) { item.baseType = trimmed; continue; } // затем базовый тип
    headerOpen = false;

    item.mods.push({ text: trimmed, ru: translateMod(trimmed) });
  }

  return item;
}

function sendCopyKeys() {
  // SendKeys '^c' — эквивалент нажатия Ctrl+C в активное окно (ToS-допустимо: не инъекция в процесс).
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-Command',
        "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^c')"],
      { timeout: 5000 },
      () => resolve(),
    );
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Прочитать буфер обмена и разобрать как предмет.
// sendCopy=true — сначала отправить Ctrl+C в активное окно и подождать ~300 мс.
export async function evaluate(sendCopy = MARKET_SEND_COPY) {
  const { clipboard } = await import('electron');
  if (sendCopy) {
    await sendCopyKeys();
    await sleep(SEND_COPY_DELAY_MS);
  }
  // Electron >= 3x: clipboard.readText() возвращает Promise<string>.
  const text = await clipboard.readText();
  const item = parseClipboard(text);
  if (!item.ok) {
    return {
      ok: false,
      hint: 'Наведи курсор на предмет в игре и нажми Ctrl+C (или включи sendCopy), затем Ctrl+Alt+E',
    };
  }
  return { ok: true, item };
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { ...REQUEST_HEADERS, ...(options.headers || {}) },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = body?.error?.message || `HTTP ${response.status}`;
    throw new Error(`Trade API: ${message}`);
  }
  return body;
}

// Лига поиска: первая не-Standard/Hardcore/Ruthless/SSF лига realm pc (как pickDefaultLeague
// в pob2-ru/src/Modules/MarketEstimate.lua). Кэшируется на сессию.
let leaguesCache = null;
async function resolveLeague() {
  if (leaguesCache) return leaguesCache;
  const data = await fetchJson(`${TRADE_API_ROOT}api/trade2/data/leagues`);
  const leagues = (data.result || [])
    .filter((l) => l.realm === TRADE_REALM)
    .map((l) => l.id)
    .filter((id) => !/^(Standard|Hardcore|Ruthless|SSF)/i.test(id));
  leaguesCache = leagues[0] || 'Standard';
  return leaguesCache;
}

function encodeLeague(league) {
  return encodeURIComponent(league).replace(/%20/g, '+');
}

// Поиск unique по имени через official trade2 API (упрощённая версия buildQuery из
// pob2-ru/src/Modules/MarketEstimate.lua). TODO (этап 2): stat-based запрос для rare —
// маппинг строк аффиксов в filters.stats брать из pob2-ru/src/Data/TradeSiteStats.lua.
// Возвращает {league, total, url, listings:[{price, currency, seller, name, ilvl}]} (до FETCH_LIMIT).
export async function tradeSearch(name) {
  const itemName = String(name || '').replace(/^Foulborn\s+/, '').trim();
  if (!itemName) throw new Error('Пустое имя предмета — искать нечего');
  const league = await resolveLeague();
  const query = {
    status: { option: 'available' },
    name: itemName,
    stats: [{ type: 'and', filters: [] }],
  };
  const searchUrl = `${TRADE_API_ROOT}api/trade2/search/${TRADE_REALM}/${encodeLeague(league)}`;
  const response = await fetchJson(searchUrl, {
    method: 'POST',
    body: JSON.stringify({ query, sort: { price: 'asc' } }),
  });
  const hashes = response.result || [];
  const siteUrl = `${TRADE_API_ROOT}trade2/search/${TRADE_REALM}/${encodeLeague(league)}/${response.id}`;
  if (!hashes.length) {
    return { league, total: response.total || 0, url: siteUrl, listings: [] };
  }

  const block = hashes.slice(0, FETCH_LIMIT).join(',');
  const fetchData = await fetchJson(
    `${TRADE_API_ROOT}api/trade2/fetch/${block}?query=${encodeURIComponent(response.id)}`,
  );
  const listings = (fetchData.result || []).map((entry) => {
    const price = entry.listing?.price;
    return {
      price: price?.amount ?? null,
      // currency приходит строкой ("chaos"); на случай объекта с name — тоже поддерживаем
      currency: (typeof price?.currency === 'string' ? price.currency : price?.currency?.name) || '',
      seller: entry.listing?.account?.name || '',
      name: entry.item?.name || itemName,
      ilvl: entry.item?.ilvl ?? null,
    };
  });
  return { league, total: response.total || listings.length, url: siteUrl, listings };
}