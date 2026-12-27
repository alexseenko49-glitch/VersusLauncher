# VersusLauncher

Лаунчер для Minecraft: Java Edition под Windows. Быстрый. Удобный. Для тебя.

## Скачать

Открой вкладку **Actions**, выбери последнюю успешную сборку и скачай архив `VersusLauncher-Windows`. Внутри:

- `VersusLauncher-Setup-….exe` — установщик;
- `VersusLauncher-Portable-….exe` — версия без установки.

Файлы не подписаны платным сертификатом, поэтому Windows может показать предупреждение SmartScreen: «Подробнее» → «Выполнить в любом случае».

## Что умеет

- Все версии Minecraft. Файлы игры и нужная Java скачиваются с серверов Mojang.
- Вход через Microsoft или игра без лицензии (без официальных серверов и Realms).
- Каталог модов Modrinth: поиск, категории и установка в один клик вместе с зависимостями.
- Forge, Fabric и OptiFine.
- Отдельные миры и моды у каждого профиля.
- Память, разрешение, оконный режим, аргументы JVM, своя Java.
- Косметика: 26 предметов (крылья, шляпы, летающие сундучки, шахматный конь) для Minecraft 1.16.5–1.21.11 с Fabric. Видна только тебе, работает и на серверах.
- Русский и английский язык.
- Лента обновлений, обучение при первом запуске, политика использования.

Игра хранится в `%APPDATA%\.versuslauncher`.

## Разработка

```bash
npm ci
npm run mod
npm start
npm test
npm run dist
```

`npm run mod` собирает мод косметики из папки `mod` (нужны Java 21 и Gradle 8.14); фигуры описаны в `scripts/make-cosmetics.js`.

`src/core` — загрузка и запуск игры, `src/main` — процесс Electron, `src/renderer` — интерфейс. `VERSUS_SHOT=файл.png npm start` сохраняет снимок главного экрана; `node scripts/smoke-game.js 1.20.4 fabric` проверяет настоящий запуск игры.

Для своего приложения Microsoft Entra задай `VERSUS_MS_CLIENT_ID`. По умолчанию используется общедоступный идентификатор, как во многих открытых лаунчерах.

VersusLauncher не связан с Mojang и Microsoft. Minecraft — товарный знак Mojang Synergies AB.
