# Отчёт: открытые инструменты экосистемы PoE/PoE2 — что перенять в PoB2-Ru

Все репозитории проверены через GitHub API (лицензия, дата последнего пуша) и README. Дата проверки: 12.12.2026.

## 1. Официальный PoB (PoE1 + PoE2)

**PathOfBuildingCommunity/PathOfBuilding-PoE2** — [github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2), Lua, ~2081 звёзд, активен (push 11.12.2026). Лицензия: в README/документации — MIT (GitHub помечает кастомный LICENSE-файл как нестандартный). это наша база форка; полный список его фич подтверждается русским README [legendaryguides/ru-pob](https://github.com/legendaryguides/ru-pob):

- Полный расчёт нападения/защиты: DPS, DoT, reserve, ауры/баффы/заряды/проклятия/сопротивления монстров, поддержка приспешников и групповых билдов.
- Планировщик дерева: самоцветы (радиусные, преобразующие, вневременные), «альтернативный путь» (Shift-клик по цепочке), импорт ссылок pathofexile.com / PoEPlanner / PoEURL, полная связка с расчётами.
- Планировщик умений: сокеты, автоприменение модификаторов предмета в гнезде, item-support gems.
- Планировщик предметов: вставка из игры (clipboard), **поиск на trade-сайте предмета, который сильнее всего улучшает билд**, база уников с выбором роллов, **система создания предметов** (префиксы/суффиксы из списков, модификаторы мастеров и сущностей), **шаблоны редких предметов** («эмуляция» будущего лута).
- Import/export: build codes, XML, автообновление.
- Compare (сравнение билдов/предметов — «насколько предмет лучше текущего»).
- Notes в билдах. Плагинов в классическом смысле нет; расширение — через форки (см. topic [github.com/topics/path-of-building](https://github.com/topics/path-of-building), 67 репозиториев).

PoE1-ветка: [PathOfBuildingCommunity/PathOfBuilding](https://github.com/PathOfBuildingCommunity/PathOfBuilding) — тот же функционал +成熟了щая экосистема (timers, plugins у сторонних сборок).

## 2. Open-source инструменты PoE2 (проверенные URL)

| Проект | Ключевые фичи | Лицензия | Активность | URL |
|---|---|---|---|---|
| **mttzzz/poe2-oracle** | Price check Ctrl+E по официальному trade API + Currency Exchange; цены валют из публичных данных GGG + poe2scout (7-дневные графики); XP-оверлей и таймер карты на HUD; **waystone marks** (метки danger/caution/wanted на модификаторах.waystone); быстрый пресет чат-команд (`/hideout`); EN/RU; автообновления с проверкой подписи; ~40 MB RAM, Rust+GPUI | MIT/Apache-2.0 (на выбор) | push 11.12.2026, 7★ | [github.com/mttzzz/poe2-oracle](https://github.com/mttzzz/poe2-oracle) |
| **XileHUD/poe_overlay** | Оверлей PoE1+PoE2: **детальный обзор модификаторов** с фильтрами/весами (PoE2: «Whittling Helper» — тиры аффиксов, ilvl-требования, что будет срезано); **crafting currency helper** (эссенции, омены, скарбы — описание по хоткею); smart clipboard (автокатегория по типу предмета); **Merchant History** (локальная история >100 сделок с аналитикой); leveling overlay с авто-детектом зоны и **интеграцией PoB** (импорт билда, дерево, gem-советы); speedrun timer с историей; item database | GPL-3.0 | push 28.07.2026, 153★ | [github.com/XileHUD/poe_overlay](https://github.com/XileHUD/poe_overlay) |
| **rajtik76/exile2exile** | Companion: интерактивное дерево PoE2 (GGPK-извлечение), build planner, **лут-фильтр генератор на базе NeverSink с подсветкой по живым ценам poe2scout**, импорт PoB-кодов, патч-нотификации. Roadmap: **diff персонажа ↔ гайд** (GGG account API + сравнение с Maxroll/Mobalytics/ninja/pobb.in). Данные: GGPK-экстракция через собственный **poe2-toolkit** (MIT, npm `@poe2-toolkit/*`) + ежедневная синхронизация уник-модов из PoB | MIT | push 11.12.2026 | [github.com/rajtik76/exile2exile](https://github.com/rajtik76/exile2exile), анонс на форуме: [pathofexile.com/forum/view-thread/3977596](https://www.pathofexile.com/forum/view-thread/3977596) |
| **zgrummons/pob2-mcp** | MCP-сервер: headless **LuaJIT-мост к движку PoB2** (`api-stdio` bridge, не требует патчей PoB), 91 инструмент: анализ/оптимизация дерева, defensive audit (3 слоя), trade API tools (поиск, price stats, «upgrade finder», shopping list), poe.ninja курсы, snapshots билдов | GPL-3.0 | push 06.07.2026 | [github.com/zgrummons/pob2-mcp](https://github.com/zgrummons/pob2-mcp) |
| **zhnpeng/WebPoB** | Веб-вьюер/планер PoB для PoE1+PoE2 в браузере: импорт pobb.in/poe.ninja, multi-spec tree diff, EN/ZH | MIT | push 11.12.2026, 27★ | [github.com/zhnpeng/WebPoB](https://github.com/zhnpeng/WebPoB) |
| **cvenzin/poe2-skilltree** | Дерево PoE2: выбор класса/восхождения, поиск нод, **превью cheapest path**, аллокация в рамках бюджета, undo/redo, шеринг билда по URL | NOASSERTION (custom; README заявляет free/open-source) | push 17.11.2026 | [github.com/cvenzin/poe2-skilltree](https://github.com/cvenzin/poe2-skilltree) |
| **Dboire9/POE2_HTC** | Веб-оптимизатор крафта PoE2: точный вероятностный расчёт («no simulation») — как скрафтить нужный предмет и сколько это стоит | не проверена детально | — | [github.com/Dboire9/POE2_HTC](https://github.com/Dboire9/POE2_HTC) |
| **Niktont/poe-craft-planner** | План крафта/фарма PoE1+PoE2: учёт цен trade-сайта и poe.ninja при планировании | не проверена | — | [github.com/Niktont/poe-craft-planner](https://github.com/Niktont/poe-craft-planner) |
| **legendaryguides/ru-pob** | Наш референс-конкурент: перевод UI + игровых данных (камни, предметы, уники, дерево) из файлов игры, билд-коды совместимы с оригиналом; доп. фич сверх перевода не заявлено | README: MIT (GitHub: NOASSERTION) | push 11.12.2026, 9★ | [github.com/legendaryguides/ru-pob](https://github.com/legendaryguides/ru-pob) |

Попутно в topic-странице [github.com/topics/path-of-building](https://github.com/topics/path-of-building) видны ещё живые проекты (update декабрь 2026): «F2 на предмете — реально ли апгрейд по расчётам PoB» (JavaScript-оверлей), «PoB → trade в один клик» (paste PoB code → pre-filled trade searches + WebSocket alerts + budget solver), i18n-механизм для PoB2 Community на **PO-файлах** (Lua, zh_TW как эталонная локализация) — последний прямо релевантен нашему i18n-слою как референс подхода, но это не legendaryguides-подход.

**Не найдено в открытом виде / не open source (прямо):**
- **poe2.ninja** и **Craft of Exile** — открытого исходного кода не нашёл (веб-сервисы; у Craft of Exile лицензия не подтверждается). Их идеи (статистика цен, симулятор крафта) переносим по спецификациям, не по коду.
- Open-source аналога «poe.ninja-like» трейд-дашборда именно для PoE2 не нашёл — closest — poe2scout-данные, используемые poe2-oracle/exile2exile (сами poe2scout closed).
- **FurkanCodes/Ponomics** ([github.com/FurkanCodes/Ponomics](https://github.com/FurkanCodes/Ponomics), C#, без лицензии, push 02.08.2026) — craft-хелпер с точными тирами аффиксов, **но читает память процесса и шлёт авто-ввод**; сам README предупреждает о риске нарушения правил GGG. **Не переносить** (ToS-запрет проекта), полезен только как источник данных о тирах (RePoE-экспорты `base_items/mods/mods_by_base`).

## 3. Оценка переноса (наш стек: Lua PoB2 + SimpleGraphic.dll + Electron; ToS: без чтения памяти; монолитно, без больших моделей)

Реально помогают и реализуемы в нашем стеке:

- **Price check по официальному trade API** (poe2-oracle, pob2-mcp trade tools) — буфер обмена/скриншот → trade2 search; ToS-легально (официальный API).
- **Тиры аффиксов и «is this an upgrade?»** (XileHUD modifier overview, PoB item compare) — данные из RePoE/глоссария, расчёт в Lua PoB.
- **Craft-советник: тиры + валютный план стоимости** (идея PoB2_HTC/craft-planner + данные RePoE) — детерминированная математика вероятностей, без моделей.
- **Tree-эвристики**: поиск нод по стат-тексту, cheapest-path превью, бюджетная аллокация (cvenzin, pob2-mcp tree tools) — у нас уже есть граф в SimpleGraphic.dll.
- **i18n на PO-файлах** — референс для нашего i18n-слоя (отдельный PoB2-проект из topic-страницы).
- **Headless LuaJIT-мост** (pob2-mcp `api-stdio`) — какdev-инструмент для автотестов расчётов.

Не переносим: чтение памяти/авто-ввод (Ponomics, POE2Radar-подобные) — ToS; speedrun-таймеры и merchant history — специфичный оверлей-PoE1-опыт, дублируются нашим overlay-направлением лишь отчасти.

## 4. Ранжированный топ-5 «что перенять первым»

1. **Оценка предмета по trade API в тултипе PoB2 («is it an upgrade?»)** — M. Уже есть половина: PoB2 умеет compare и trade-поиск улучшений; добавить в наш тултип-слой (SimpleGraphic.dll) кнопку/горячую клавишу → запрос trade2 → бейдж «+X% к DPS / дороже Y». Обоснование: самая частая игровая задача трейд-цикла, конвертирует PoB2-Ru в «один инструмент».
2. **Крафт-подсказки: тиры аффиксов + валютный план** — M. Данные RePoE (как в exile2exile/Ponomics-датапайплайне, только экспорты, без памяти), детерминированный расчёт EV валюты (идея POE2_HTC). Прямое закрытие задачи из контекста («крафт-подсказки в тултипах»).
3. **Node hints 2.0: поиск нод по статам + cheapest-path + «ноды в пределах X очков»** — S/M. Уникальные фичи cvenzin/poe2-skilltree и pob2-mcp tree tools; наш граф-рендерер уже в dll, эвристики графовые. Усиливает уже сделанный блок «Подсказки» нод.
4. **Waystone/карта-модификатор marks + currency helper (описание валют по хоткею из данных игры)** — S/M. От poe2-oracle и XileHUD: чистые данные (таблицы игры/RePoE) + простой UI в оверлее; дёшево, заметно в игре.
5. **Референс i18n-механизма (PO-файлы) и headless-мост для тестов** — S. Два отдельных источника: PO-подход к локализации PoB2 (рефакторинг нашего i18n-слоя на систематизированные каталоги строк) и `api-stdio`-мост pob2-mcp (CI-тесты расчётов форка при слиянии апстрима).

**Оставить отдельными инструментами:**
- **Генератор лут-фильтров** (exile2exile/NeverSink) — отдельная предметная область с большим объёмом данных и CI-пайплайном; в PoB2-Ru достаточно экспорта «цели по луту» в текст.
- **LLM/MCP-советник** (pob2-mcp, pob-agent-tools) — по нашей спецификации `docs/spec-neural-hints.md` это opt-in; мост полезен как dev-инструмент, в продукт не тащим.
- **Merchant history / speedrun timer** (XileHUD) — оверлейная ниша PoE1-типа, не ядро «русского PoB с фичами».
- **Craft of Exile / poe2.ninja** — закрытые веб-сервисы; используем только как источники иде́й и, где легально, публичные данные (Currency Exchange GGG, poe2scout через их API-паттерны).