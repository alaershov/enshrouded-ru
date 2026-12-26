# Выпуск Enshrouded RU

Игроки скачивают готовый ZIP из [GitHub Releases](https://github.com/alaershov/enshrouded-ru/releases). На [Nexus Mods](https://www.nexusmods.com/games/enshrouded), [PlayGround](https://www.playground.ru/enshrouded/file) и [ModsLab](https://modslab.net/ru/enshrouded/) загружай тот же файл вручную. Для первого выпуска хватит GitHub и Nexus.

## Первая отправка проекта

Репозиторий использует SHA-256 и ветку `main`. Нужны актуальный Git и Node.js 24. В корне проекта проверь адрес `origin`, состав коммита и результат сборки. Для первой отправки выполни команды по очереди, остановись при ошибке.

```powershell
git remote -v
git status
git log -1 --stat
node --test test/*.test.ts
node tools/cli.ts package
git push -u origin main
```

Перед публичной отправкой проверь адрес автора коммита. В публичном репозитории видны редактор, заметки проверки, исходные строки и черновики из `translations/`. Полные словари игры, резервные копии и локальные сборки остаются на компьютере. Релизы закрытого репозитория доступны только людям с доступом к нему.

## Проверка и публикация

1. В [Actions → Enshrouded RU](https://github.com/alaershov/enshrouded-ru/actions/workflows/release.yml) выбери **Run workflow** на ветке `main`. Вручную запускаются тесты и сборка без публикации. Если Actions отключены, включи их в настройках репозитория.
2. Скачай артефакт `release-files`. Внутри лежат описание `notes.md` и ZIP для игроков. Сверь название ZIP и количество правок с `notes.md`. По [инструкции](README.md#установка) импортируй внутренний ZIP в Kiln без распаковки. Проверь статус **On**, журнал `kiln/logs/kiln.log`, несколько исправлений в игре и отключение мода. Для первой беты ожидается `applied=41 skipped=0`. Например, найди «Брёвна» и «Призрачный оберег».
3. Убедись, что запускаешь команды из того же коммита, который проверил. **Отправка тега автоматически публикует версию.** Для первой беты выполни в корне проекта

```powershell
git tag -a v0.1.0-beta.1 -m "Enshrouded RU 0.1.0 beta 1"
git push origin v0.1.0-beta.1
```

Обычный push в ветку и pull request запускают только тесты. Для тега workflow сверяет версию и состав сборки, затем создаёт релиз с ZIP и инструкцией через встроенный `GITHUB_TOKEN`. Личный токен для этого не нужен. Если публикация не удалась, открой журнал задания `publish` и проверь разрешение `contents: write`. Не перемещай опубликованные теги.

## Следующие версии

Базовая версия задаётся в `mod/mod.json`, например `0.1.0`. Для нового цикла поменяй её, например на `0.2.0`. Суффикс беты добавляется в манифест внутри ZIP автоматически.

| Тег | Статусы правок | GitHub |
| --- | --- | --- |
| `v0.1.0-beta.2` | На тесте и Утверждено | Pre-release |
| `v0.1.0` | Только Утверждено | Стабильный выпуск |

Выбери нужные статусы в редакторе. Для стабильного выпуска нужна хотя бы одна утверждённая правка. Черновики, отметки «Утверждено без правок» и метка probe исключены из обоих вариантов.

```powershell
$tag = 'v0.1.0-beta.2'
node tools/cli.ts prepare $tag
node --test test/*.test.ts
git add mod/mod.json mod/src/mod.lua translations/ru.json release.json CORRECTIONS.md
git diff --cached --stat
git commit -m "Подготовить $tag"
git push
```

Команда `prepare` сверяет строки с установленной игрой и создаёт ZIP в `dist/`. В `release.json` записываются тег, SVN, аргументы подстановок и контрольная сумма манифеста и Lua с учётом SVN. Если игра установлена в другом месте, добавь `--game "путь к игре"`. После изменений в моде повтори подготовку и зафиксируй обновлённый файл.

При каждой подготовке `prepare` заново создаёт [список исправленных строк](CORRECTIONS.md) из тех же правок, которые вошли в ZIP. Файл содержит полный список для выбранной версии. Редактировать его вручную не нужно. Включи его в коммит вместе с `release.json`. В описании релиза ссылка ведёт на список по тегу этой версии.

Команда `node tools/cli.ts package` воспроизводит сборку без игры и проверяет `release.json` и `CORRECTIONS.md`. Если список устарел или отсутствует, повтори `prepare` и добавь обновлённый файл в коммит. Эту проверку выполняет и GitHub. После проверки ZIP отправь тег отдельной командой.

```powershell
git tag -a $tag -m "Enshrouded RU $tag"
git push origin $tag
```

## Карточка мода на Nexus Mods

В **Upload Mod** выбери **Enshrouded**. Пример названия — **Enshrouded RU – Russian Translation Fixes**. В начале описания укажи назначение и способ установки на английском.

> Client-side corrections to the official Russian translation of Enshrouded. Install on the player's PC only. Drag the ZIP into Kiln Launcher without extracting it and enable Enshrouded RU in the active profile.

Добавь по-русски примеры правок, 2–3 скриншота до и после, номер сборки игры, ссылку на [Kiln Launcher](https://frostdev.io/kiln/download), инструкцию из `dist/notes.md` и ссылку на [обратную связь](https://github.com/alaershov/enshrouded-ru/issues). Пометь тестовую версию как бету. При обновлении добавь новый файл на существующую страницу и перечисли изменения.
