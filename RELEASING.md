# Как выпустить Enshrouded RU на GitHub

Для тестирования выпусти **Pre-release**. У беты будет своя страница в [GitHub Releases](https://github.com/alaershov/enshrouded-ru/releases) с ZIP мода и описанием. В открытом репозитории её сможет скачать любой. В закрытом потребуется доступ к репозиторию.

**Публикацию запускает команда `git push origin <тег>`.** GitHub Actions сам проверит мод, соберёт ZIP и создаст релиз. Кнопка **Run workflow** запускает только проверку и сборку. Создавать релиз вручную через **Draft a new release** не нужно.

## 1. Проверь версию

Если нужная версия уже подготовлена в `main`, начинай здесь. Для примера возьмём первую бету `v0.1.0-beta.1`. Если после подготовки менялись правки или код мода, сначала [подготовь новую версию](#как-подготовить-следующую-версию).

Открой PowerShell в корне проекта. Нужны Git и Node.js 24. Выполняй команды по очереди и остановись при ошибке.

```powershell
git fetch origin
git status --short --branch
```

Проверь, что первая строка — `## main...origin/main`. Если ветка отстаёт, обнови её через `git pull --ff-only origin main`. В релиз попадёт последний коммит в `main` на GitHub. Если хочешь включить локальные изменения, сначала сделай коммит и отправь его через `git push origin main`.

```powershell
$tag = (Get-Content -Raw release.json | ConvertFrom-Json).tag
$tag
node tools/cli.ts package $tag
```

- `$tag` берёт номер версии из [release.json](release.json). Для первой беты ожидается `v0.1.0-beta.1`. Убедись, что такого тега ещё нет в [Tags](https://github.com/alaershov/enshrouded-ru/tags).
- Последняя команда проверяет состав мода и создаёт локальный ZIP. Для первой беты ожидается 41 правка и файл `dist/enshrouded_rus-0.1.0-beta.1.zip`. Вручную загружать его на GitHub не нужно.

## 2. Запусти публикацию

Тег — это метка версии на конкретном коммите. В том же окне PowerShell выполни две команды.

```powershell
git tag -a $tag -m "Enshrouded RU $tag" origin/main
git push origin $tag
```

Первая команда создаёт тег локально. **Вторая отправляет тег на GitHub и запускает выпуск.**

## 3. Проверь результат на GitHub

1. Открой [Actions → Enshrouded RU](https://github.com/alaershov/enshrouded-ru/actions/workflows/release.yml) и выбери запуск с тегом своей версии.
2. Дождись двух зелёных галочек. Задание **build** запускает тесты и собирает ZIP. Задание **publish** создаёт страницу релиза и прикрепляет архив.
3. Открой [Releases](https://github.com/alaershov/enshrouded-ru/releases) и нажми на название своего выпуска. Для первой беты проверь пометку **Pre-release** и файл `enshrouded_rus-0.1.0-beta.1.zip` в разделе **Assets**.
4. Скопируй адрес страницы этой версии из браузера и поделись им вместе со ссылкой на [установку в README](https://github.com/alaershov/enshrouded-ru#установка).

Если **publish** пропущен, проверь, что открыл запуск по тегу. Обычный push в ветку запускает только тесты. Если задание отмечено красным, нажми на него и открой шаг с ошибкой. Не переноси уже опубликованный тег на другой коммит.

## Как подготовить следующую версию

Для новой беты нужны Windows, Git, Node.js 24 и установленная игра. Пример ниже — переход с `v0.1.0-beta.1` на `v0.1.0-beta.2`.

1. Сохрани правки в [редакторе](DEVELOPMENT.md#локальный-редактор). В бету попадут статусы «На тесте» и «Утверждено». Черновики останутся в редакторе.
2. Проверь поле `version` в [mod/mod.json](mod/mod.json). Для обеих бет оставь `0.1.0`. Если переходишь на `v0.2.0-beta.1`, укажи `0.2.0`. Сборщик добавит суффикс беты сам.
3. Для краткого описания изменений на GitHub добавь файл `release-notes/v0.1.0-beta.2.md` с именем своего тега и включи его в коммит. Без этого файла сборщик использует стандартное описание с инструкцией по установке.
4. В PowerShell из корня проекта на ветке `main` выполни команды по очереди.

```powershell
$tag = 'v0.1.0-beta.2'
node tools/cli.ts prepare $tag
node --test test/*.test.ts
```

Команда `prepare` сверяет строки с игрой, собирает ZIP в `dist/` и обновляет `release.json` и [CORRECTIONS.md](CORRECTIONS.md). Если игра не найдена, укажи папку вручную, например `node tools/cli.ts prepare $tag --game "D:\SteamLibrary\steamapps\common\Enshrouded"`.

После успешных тестов проверь состав коммита и отправь изменения в `main`.

```powershell
git add mod/mod.json mod/src/mod.lua translations/ru.json release.json CORRECTIONS.md
git diff --cached --stat
git commit -m "Подготовить $tag"
git push origin main
```

Теперь [вернись к шагу 1](#1-проверь-версию). Команды прочитают новый тег из `release.json`.

Для стабильного выпуска используй тег без суффикса, например `v0.1.0`. В него войдут только правки со статусом «Утверждено». Нужна хотя бы одна такая правка.
