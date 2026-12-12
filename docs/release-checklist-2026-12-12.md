# Чек-лист финального релиза PoE2-Ru (ночь 12.12.2026)

Порядок выполнения после completions всех workerов:

1. **Приёмка i18n (agent-21):** личный просмотр диффа Lang_ru/Main; luajit loadfile;
   запуск 15 сек + kill по PID; grep-проверка живости ключей; переключение EN/RU в коде.
2. **Приёмка market (agent-23):** просмотр MarketEstimate.lua + хука ItemsTab; юнит-смоук
   с заглушкой trade-запросов; запуск 15 сек + kill по PID; коммит от моего имени
   (worker не коммитил).
3. **Ревьюер (agent-22):** личный разбор замечаний; blocker/major — доработка сабагентом,
   minor/nit — по решению; зафиксировать в docs.
4. **Авто-синхронизация (worker по docs/spec-auto-sync-pob2.md):** запуск ПОСЛЕ приёмки i18n
   (конфликт Main.lua/Lang_ru); приёмка по её критериям.
5. **Финальная пересборка упаковки:**
   - обновить worktree `pob2-pack` до HEAD ветки ru (`git -C pob2-pack checkout <sha>` или
     пересоздать worktree), наложить verified runtime (DLL-набор + атласы из pob2-ru/runtime);
   - `bash packaging/make-portable.sh <worktree>`;
   - `powershell -File packaging/make-installer.ps1`;
   - launch-тест portable exe (15 сек, kill по PID; имя exe с пробелами);
   - проверить состав: нет Settings.xml/Builds/HeadlessWrapper/poe_api_response.json.
6. **Релиз форка на GitHub:**
   - `gh release create ru-0.25.0.1` (или .2 если вошли market/i18n/авто-синхронизация)
     в SeVeRSeVeR/PoE2-Ru-SeVeR (бывший PathOfBuilding-PoE2, переименован 12.12.2026) с артефактами: Setup exe + portable zip +
     tar DLL-набора (SimpleGraphicDLLs-ru.tar);
   - notes из docs/CHANGELOG-FORK.md (секция релиза);
   - push ветки ru (и simplegraphic-clone при изменениях патча).
7. **Оверлей:** релиз v0.3.0 уже опубликован; при новых коммитах — тег v0.3.1 + пересборка
   `npm run dist` + артефакт.
8. **Процессы:** финальная проверка tasklist на зависшие PoB2/overlay/makensis/cl.exe;
   kill только по своим PID; worktree `pob2-pack` удалить (`git worktree remove --force`)
   ПОСЛЕ пересборки.
9. **Финальный отчёт пользователю:** что сделано, артефакты и пути, что отложено (этапы),
   решения, принятые без пользователя (списком), риски.