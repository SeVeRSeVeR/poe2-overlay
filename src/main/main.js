import { app, BrowserWindow, ipcMain, globalShortcut } from 'electron';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TREE_JSON = path.join(__dirname, '..', '..', 'data', 'tree.json');
const GLOSSARY_JSON = path.join(__dirname, '..', '..', 'data', 'glossary.json');
const HINTS_JSON = path.join(__dirname, '..', '..', 'data', 'node-hints.json');
// Основной хоткей — Ctrl+Shift+O; если он занят другим приложением (register вернул false),
// регистрируется запасной. Активный хоткей сообщается renderer-у для бейджа.
const HOTKEY_CANDIDATES = ['CommandOrControl+Shift+O', 'CommandOrControl+Alt+O'];

let win = null;
let clickThrough = false;
let activeHotkey = null;
let quitHotkeyRegistered = false;

function toggleClickThrough() {
  if (!win || win.isDestroyed()) return;
  clickThrough = !clickThrough;
  // forward:true — события mouse move/scroll всё равно уходят в страницу,
  // но клики и фокус проходят насквозь (тултипы в этом режиме не работают).
  win.setIgnoreMouseEvents(clickThrough, { forward: true });
  win.webContents.send('overlay:clickthrough-state', clickThrough);
}

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    transparent: true,
    frame: false,
    alwaysOnTop: 'screen-saver',
    skipTaskbar: true,
    focusable: false,
    resizable: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      sandbox: false, // ESM-преload требует sandbox:false
    },
  });

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.webContents.on('did-finish-load', () => {
    win.webContents.send('overlay:init', {
      hotkey: activeHotkey,
      clickThrough,
      quitHotkey: quitHotkeyRegistered,
    });
  });

  ipcMain.handle('tree:load', async () => {
    try {
      return JSON.parse(readFileSync(TREE_JSON, 'utf8'));
    } catch (err) {
      return { error: `Не удалось прочитать data/tree.json: ${err.message}. Запусти: node tools/extract-tree.js` };
    }
  });

  ipcMain.handle('glossary:load', async () => {
    try {
      return JSON.parse(readFileSync(GLOSSARY_JSON, 'utf8'));
    } catch (err) {
      return { error: `Не удалось прочитать data/glossary.json: ${err.message}. Запусти: npm run glossary` };
    }
  });

  // Подсказки нод — необязательные данные: при ошибке renderer молча скрывает блок подсказок.
  ipcMain.handle('hints:load', async () => {
    try {
      return JSON.parse(readFileSync(HINTS_JSON, 'utf8'));
    } catch (err) {
      return { error: `Не удалось прочитать data/node-hints.json: ${err.message}` };
    }
  });

  // Окно создаётся с focusable:false (оверлей не крадёт фокус у игры).
  // Панель импорта кода требует ввода текста — renderer временно включает фокус.
  ipcMain.handle('overlay:set-focusable', async (_event, focusable) => {
    if (!win || win.isDestroyed()) return;
    const focus = Boolean(focusable);
    win.setFocusable(focus);
    if (focus) win.focus();
    else win.blur(); // после закрытия панели фокус не остаётся за оверлеем
  });

  for (const candidate of HOTKEY_CANDIDATES) {
    if (globalShortcut.register(candidate, toggleClickThrough)) {
      activeHotkey = candidate;
      console.log(`Зарегистрирован хоткей: ${candidate}`);
      break;
    }
    console.warn(`Хоткей ${candidate} занят другим приложением`);
  }
  if (!activeHotkey) console.error('Не зарегистрирован ни один хоткей переключения click-through');

  // Единственный способ закрыть frameless-окно с клавиатуры.
  const quitHotkeyOk = globalShortcut.register('CommandOrControl+Alt+Q', () => app.quit());
  if (quitHotkeyOk) {
    console.log('Зарегистрирован хоткей выхода: CommandOrControl+Alt+Q');
  } else {
    console.warn('Хоткей выхода CommandOrControl+Alt+Q не зарегистрирован (занят другим приложением)');
  }
  quitHotkeyRegistered = quitHotkeyOk;
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => globalShortcut.unregisterAll());