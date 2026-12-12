-- Тест-харнесс глоссария игровых данных в Lang_ru (i18n-слой форка PoB2, ветка ru).
-- Запуск из корня оверлей-репо PoE2:
--   luajit.exe tools/test-lang-glossary.lua
-- (luajit: simplegraphic/build/vcpkg_installed/x64-windows/tools/luajit/luajit.exe)
--
-- Проверяет:
--   1) Lang_ru_glossary.lua загружается и содержит таблицы nodes/stats/keywords/
--      classes/labels/segments и паттерны;
--   2) translate() (через подменённый DrawString) переводит строки тултипов нод
--      при main.language == "ru": имена нод, stat-строки, классы/восхождения,
--      съём ведущих цветовых кодов SimpleGraphic, runtime-правила
--      "Grants Skill: X" / "+N to <атрибут>", паттерны динамических строк,
--      стат-лейблы интерфейса (labels) и их подстрочные замены внутри
--      динамических строк (segments);
--   3) регресс EN: при main.language == "en" те же строки возвращаются без изменений.

local scriptDir = (arg and arg[0] or ""):match("^(.*[/\\])") or ""
local root = scriptDir .. ".."
local langPath = root .. "/pob2-ru/src/Modules/Lang_ru.lua"
local glossaryPath = root .. "/pob2-ru/src/Modules/Lang_ru_glossary.lua"

-- Заглушки глобалов SimpleGraphic: захватывают рисуемый текст (6-й аргумент
-- DrawString, 3-й у DrawStringWidth/DrawStringCursorIndex).
local captured = nil
local capturedFont = nil
DrawString = function(left, top, align, height, font, text)
	captured = text
	capturedFont = font
	return 0, 0
end
DrawStringWidth = function(height, font, text)
	captured = text
	capturedFont = font
	return 0
end
DrawStringCursorIndex = function(height, font, text, cursorX, cursorY)
	captured = text
	return 0
end
-- Заглушка загрузчика модулей SimpleGraphic (LoadModule в рантайме грузит файлы
-- относительно CWD; здесь — абсолютные пути из корня оверлей-репо).
LoadModule = function(name)
	assert(name == "Modules/Lang_ru_glossary", "неожиданный LoadModule: " .. tostring(name))
	return dofile(glossaryPath)
end

-- 1. Глоссарий загружается сам по себе
local glossary = dofile(glossaryPath)
assert(type(glossary) == "table", "глоссарий не таблица")
assert(type(glossary.nodes) == "table" and type(glossary.stats) == "table"
	and type(glossary.keywords) == "table" and type(glossary.classes) == "table"
	and type(glossary.patterns) == "table", "в глоссарии нет таблиц")
assert(type(glossary.labels) == "table", "в глоссарии нет таблицы labels")
assert(type(glossary.segments) == "table", "в глоссарии нет таблицы segments")
assert(glossary.nodes["Mauling Stuns"] == "Оглушение и избиение", "нет ключа Mauling Stuns")
assert(glossary.labels["Average Damage"] == "Средний урон", "нет лейбла Average Damage")
print(("глоссарий: nodes=%d stats=%d keywords=%d classes=%d labels=%d segments=%d patterns=%d"):format(
	(function() local n = 0 for _ in pairs(glossary.nodes) do n = n + 1 end return n end)(),
	(function() local n = 0 for _ in pairs(glossary.stats) do n = n + 1 end return n end)(),
	(function() local n = 0 for _ in pairs(glossary.keywords) do n = n + 1 end return n end)(),
	(function() local n = 0 for _ in pairs(glossary.classes) do n = n + 1 end return n end)(),
	(function() local n = 0 for _ in pairs(glossary.labels) do n = n + 1 end return n end)(),
	#glossary.segments,
	#glossary.patterns))

-- 2. Lang_ru перехватывает DrawString* (загружается после заглушек)
main = { language = "ru" }
dofile(langPath)
assert(type(DrawString) == "function", "DrawString не подменён")

local function draw(text)
	captured = nil
	DrawString(0, 0, 0, 0, nil, text)
	return captured
end

-- Тестовые строки: фактический вид из PassiveTreeView.lua (склейки с цветовыми
-- кодами "^xF8E6CA"..dn, colorCodes.MAGIC..line, colorCodes.TIP.."Tip: ...",
-- "^xFFD700"..formatNumSep(N).." Gold ^7required to ...") + голые варианты.
local tests = {
	-- имя ноды: голый вид и фактическая склейка с кодом (без пробела — как в коде)
	{ "Mauling Stuns", "Оглушение и избиение" },
	{ "^xF8E6CAMauling Stuns", "^xF8E6CAОглушение и избиение" },
	{ "^xF8E6CA Mauling Stuns", "^xF8E6CA Оглушение и избиение" },
	-- stat-строка: голый вид и фактическая склейка с colorCodes.MAGIC
	{ "40% increased Stun Buildup against enemies within 2 metres",
		"40% повышение скорости накопления шкалы оглушения по врагам в радиусе 2 м" },
	{ "^x8888FF40% increased Stun Buildup against enemies within 2 metres",
		"^x8888FF40% повышение скорости накопления шкалы оглушения по врагам в радиусе 2 м" },
	-- паттерны динамических строк (число может сливаться с индексным кодом "^7")
	{ "^729 points to node", "^729 очков до ноды" },
	{ "29 points to node ^8(Can be allocated without pathing to it)",
		"29 очков до ноды ^8(её можно выделить, не ведя к ней путь)" },
	{ "^77 nodes in trace path", "^77 нод в трассировке пути" },
	{ "3 points gained from unallocating these nodes", "3 очков получается при снятии этих нод" },
	{ "^xFFD7001,234 Gold ^7required to unallocate these nodes",
		"^xFFD7001,234 золота ^7нужно для снятия этих нод" },
	{ "^xFFD700500 Gold ^7required to unallocate this node",
		"^xFFD700500 золота ^7нужно для снятия этой ноды" },
	-- runtime-правила
	{ "Grants Skill: Time Snap", "Дарует умение: Момент времени" },
	{ "+5 to Intelligence", "+5 к интеллекту" },
	{ "+10 to Strength", "+10 к силе" },
	-- классы и восхождения (join internalId<->name)
	{ "Witch", "Ведьма" },
	{ "Warbringer", "Вестник войны" },
	-- статичные строки тултипа (ru-таблица)
	{ "^7Allocating this node and all nodes leading to it will give you:",
		"^7Выделение этого ноды и всех нод, ведущих к ней, даст вам:" },
	{ "Tip: Press Ctrl+D to disable the display of stat differences.",
		"Подсказка: нажмите Ctrl+D, чтобы отключить отображение различий статов." },
	{ "^x80A080Tip: Press Ctrl+D to disable the display of stat differences.",
		"^x80A080Подсказка: нажмите Ctrl+D, чтобы отключить отображение различий статов." },
	-- хвостовой "^7" от wrapping'а Tooltip:AddLine (Classes/Tooltip.lua, maxWidth)
	{ "^x80A080Tip: Press Ctrl+D to disable the display of stat differences.^7",
		"^x80A080Подсказка: нажмите Ctrl+D, чтобы отключить отображение различий статов.^7" },
	{ "^x8888FF40% increased Stun Buildup against enemies within 2 metres^7",
		"^x8888FF40% повышение скорости накопления шкалы оглушения по врагам в радиусе 2 м^7" },
	{ "Tip: Hold Ctrl to hide this tooltip.^7",
		"Подсказка: удерживайте Ctrl, чтобы скрыть этот тултип.^7" },
	-- ruPrefix: хвост (имя требуемой ноды) остаётся как есть — имена остаются оригинальными
	{ "^xFF9922Requires allocation of node: Mauling Stuns",
		"^xFF9922Требуется выделить ноду: Mauling Stuns" },
	-- стат-лейблы интерфейса (глоссарий labels, точное совпадение)
	{ "Average Damage", "Средний урон" },
	{ "Evasion rating", "Уклонение" },
	{ "Attack Rate", "Скорость атаки" },
	{ "Socket Group: Both", "Группа гнёзд: оба набора" },
	-- формат левой панели билда (Build.lua/TextListControl): labelColor..label..":"
	{ "^7Average Damage:", "^7Средний урон:" },
	{ "^x88FFFFEnergy Shield:", "^x88FFFFЭнергетический щит:" },
	{ "Evasion rating:", "Уклонение:" },
	-- подстрочные замены (глоссарий segments): лейбл внутри динамической строки
	-- сравнения тултипа ноды (Build:AddStatComparesToTooltip + BuildDisplayStats)
	{ "+0.1 Average Damage (+25.6%)", "+0.1 Средний урон (+25.6%)" },
	{ "+12 Evasion rating (+3.4%)", "+12 Уклонение (+3.4%)" },
	-- сегмент с динамическим хвостом: хвост остаётся как есть (известный пробел)
	{ "Socket Group: Set 1", "Группа гнёзд: Set 1" },
	{ "^7Main Skill: Set 1", "^7Основной навык: Set 1" },
	-- безопасность segments: лейбл, подстрочная замена которого задела бы
	-- посторонние строки (Total Life Degen и пр.), исключён — строка не меняется
	{ "Total Life Degen", "Total Life Degen" },
}

local failures = 0
print("\n=== RU (main.language = \"ru\") ===")
for _, t in ipairs(tests) do
	local orig, expected = t[1], t[2]
	local got = draw(orig)
	local ok = got == expected
	if not ok then failures = failures + 1 end
	print((ok and "OK  " or "FAIL") .. " " .. string.format("%q", orig) .. " -> " .. string.format("%q", got or ""))
	if not ok then
		print("     ожидалось: " .. string.format("%q", expected))
	end
end

-- DrawStringWidth использует ту же подмену
captured = nil
DrawStringWidth(16, nil, "Mauling Stuns")
if captured ~= "Оглушение и избиение" then
	failures = failures + 1
	print("FAIL DrawStringWidth: " .. string.format("%q", captured or ""))
else
	print("OK   DrawStringWidth(\"Mauling Stuns\") -> \"Оглушение и избиение\"")
end

-- 3. Регресс EN: тот же набор строк без изменений (кэш сбрасывается при смене языка)
main.language = "en"
print("\n=== Шрифт: FONTIN* -> Liberation Sans при кириллице (RU) ===")
main.language = "ru"
DrawString(0, 0, 0, 14, "FONTIN", "Mauling Stuns")
assert(capturedFont == "VAR", "FONTIN не заменён: " .. tostring(capturedFont))
DrawString(0, 0, 0, 14, "FONTIN SC", "40% increased Stun Buildup against enemies within 2 metres")
assert(capturedFont == "VAR", "FONTIN SC не заменён: " .. tostring(capturedFont))
-- переведённый лейбл содержит кириллицу — семейство заменяется на VAR
DrawString(0, 0, 0, 14, "FONTIN", "Attack Rate")
assert(capturedFont == "VAR", "FONTIN не заменён для переведённого лейбла: " .. tostring(capturedFont))
-- строка без перевода (исключённый из segments лейбл) — семейство не меняется
DrawString(0, 0, 0, 14, "FONTIN", "Total Life Degen")
assert(capturedFont == "FONTIN", "FONTIN заменён без кириллицы: " .. tostring(capturedFont))
DrawString(0, 0, 0, 14, "VAR", "Mauling Stuns")
assert(capturedFont == "VAR", "VAR подменён: " .. tostring(capturedFont))

main.language = "en"
print("\n=== EN passthrough (main.language = \"en\") ===")
for _, t in ipairs(tests) do
	local orig = t[1]
	local got = draw(orig)
	local ok = got == orig
	if not ok then failures = failures + 1 end
	print((ok and "OK  " or "FAIL") .. " " .. string.format("%q", orig) .. (ok and "" or (" -> " .. string.format("%q", got or ""))))
end

DrawString(0, 0, 0, 14, "FONTIN", "Mauling Stuns")
assert(capturedFont == "FONTIN", "EN: FONTIN подменён: " .. tostring(capturedFont))

print(("\nИтого: %d тестов, %d провалов"):format(#tests * 2 + 1, failures))
os.exit(failures > 0 and 1 or 0)