'use strict';
// Язык интерфейса. Исходные тексты — русские, ключи словаря — они же; {0}, {1} — подстановки.
// Перевод идёт в одном месте, поэтому ошибки ядра и главного процесса тоже переводятся при показе.
((root) => {
  const EN = {
    // главная
    'Быстрый. Удобный. Для тебя.': 'Fast. Simple. Made for you.', 'Твой лаунчер для Minecraft': 'Your Minecraft launcher',
    'Главная': 'Home', 'Профили': 'Profiles', 'Косметика': 'Cosmetics', 'Настройки': 'Settings', 'О': 'About', 'лаунчере': '',
    'Версия лаунчера:': 'Launcher version:', 'Свернуть': 'Minimize', 'Развернуть': 'Maximize', 'Закрыть': 'Close',
    'Выбор версии Minecraft': 'Minecraft version', 'Открыть папку игры': 'Open game folder', 'Профиль': 'Profile', 'Управление профилями': 'Manage profiles',
    'Играть': 'Play', 'Настройки игры': 'Game settings', 'Разрешение экрана:': 'Resolution:', 'Выделение памяти:': 'Memory:', 'Оконный режим': 'Windowed mode',
    'Дополнительные аргументы JVM': 'Extra JVM arguments', 'Изменить аргументы JVM': 'Edit JVM arguments', 'Дополнительно': 'Extras',
    'Включить Forge': 'Enable Forge', 'Включить Fabric': 'Enable Fabric', 'Установить моды': 'Install mods', 'Управление модами': 'Manage mods', 'Использовать OptiFine': 'Use OptiFine',
    'Новости': 'News', 'Все новости': 'All news', 'Авто': 'Auto', '{0} ГБ': '{0} GB',
    'Показать ещё...': 'Show more...', 'Найти версию': 'Find a version', 'Ничего не найдено': 'Nothing found', 'Нет связи с Mojang': 'Cannot reach Mojang', 'Меньше': 'Show less',
    'лицензия': 'licensed', 'Установлена': 'Installed', 'Скачается при первом запуске': 'Downloads on first launch', 'без лицензии, ник {0}': 'unlicensed, nickname {0}', 'Установлена · {0}': 'Installed · {0}', 'Скачается при первом запуске · {0}': 'Downloads on first launch · {0}',
    'Исправления ошибок и улучшения производительности!': 'Bug fixes and performance improvements!', 'Официальная версия Minecraft: Java Edition.': 'Official Minecraft: Java Edition release.',
    'Fabric работает с версии 1.14. Для этой версии выбери Forge.': 'Fabric needs 1.14 or newer. Choose Forge for this version.',
    'OptiFine выключен: он не работает с Fabric.': 'OptiFine is off: it does not work with Fabric.', 'Fabric выключен: он не работает с OptiFine.': 'Fabric is off: it does not work with OptiFine.',
    'Включил {0}: без загрузчика моды не работают.': '{0} is on: mods need a loader.',
    // OptiFine
    'Скачать OptiFine для {0}': 'Get OptiFine for {0}', 'Скачай OptiFine для {0}': 'Download OptiFine for {0}',
    'Откроется официальный сайт OptiFine. Найди версию {0}, нажми «Mirror», затем «Download» — файл попадёт в лаунчер автоматически.': 'The official OptiFine site will open. Find version {0}, click “Mirror”, then “Download”. The launcher picks the file up automatically.',
    'Если нужной версии в списке нет, OptiFine для неё ещё не вышел.': 'If the version is not listed, OptiFine has not been released for it yet.', 'Не сейчас': 'Not now', 'Открыть сайт': 'Open site',
    'OptiFine скачан. Можно играть!': 'OptiFine is ready. Time to play!', 'Это OptiFine для {0}, а выбрана версия {1}.': 'This OptiFine is for {0}, but {1} is selected.', 'OptiFine не скачался. Попробуй ещё раз.': 'OptiFine did not download. Try again.',
    // запуск
    'Закрыть игру?': 'Close the game?', 'Несохранённый прогресс может потеряться. Лучше выйти через меню самой игры.': 'Unsaved progress may be lost. It is better to quit from the game menu.', 'Отмена': 'Cancel', 'Закрыть игру': 'Close game',
    'Войди в аккаунт ещё раз': 'Sign in again', 'Войти в Microsoft': 'Sign in with Microsoft', 'Вход в Microsoft': 'Microsoft sign-in', 'Не получилось запустить': 'Could not launch', 'Повторить': 'Try again',
    'Игра без лицензии': 'Playing without a license',
    'Играть без лицензии — не очень хорошо: разработчики не получают денег за свою работу. На официальные серверы и в Realms зайти не получится, скина тоже не будет. Если игра нравится — лучше купи её.': 'Playing without a license is not great: the developers do not get paid for their work. You cannot join official servers or Realms, and your skin will not show. If you like the game, please buy it.',
    'Твой ник': 'Your nickname', 'Больше не показывать': 'Do not show again', 'Купить игру': 'Buy the game', 'Играть без лицензии': 'Play without a license',
    'Привет, {0}! Лицензия подключена.': 'Hi, {0}! Your license is connected.', 'Отменить': 'Cancel', 'Игра запущена': 'Game is running', 'Нажми, чтобы закрыть': 'Click to close',
    '{0}: шаг {1} из {2}': '{0}: step {1} of {2}', '{0}: {1} из {2} МБ': '{0}: {1} of {2} MB',
    'Игра закрылась с ошибкой': 'The game crashed', 'Код {0}': 'Code {0}', 'Открыть журнал': 'Open log', 'Понятно': 'Got it',
    // окна
    'Аргументы JVM': 'JVM arguments', 'Для опытных игроков. Память здесь указывать не нужно — она задаётся в «Выделении памяти».': 'For advanced players. Do not set memory here, use the “Memory” option instead.', 'Сбросить': 'Reset', 'Сохранить': 'Save', 'Аргументы сохранены.': 'Arguments saved.',
    'Например, Выживание': 'For example, Survival', 'Изменить профиль': 'Edit profile', 'Новый профиль без лицензии': 'New unlicensed profile', 'Без лицензии играть можно, но это не очень хорошо, и на официальные серверы зайти нельзя.': 'You can play without a license, but it is not great, and you cannot join official servers.',
    'Название': 'Name', 'Ник в игре': 'In-game nickname',
    'Мои моды': 'My mods', 'Найти на Modrinth': 'Find on Modrinth', 'Включён': 'On', 'Выключен': 'Off', 'Включить или выключить': 'Turn on or off', 'Удалить': 'Delete', 'Пока пусто. Найди мод на Modrinth или перетащи сюда .jar-файл.': 'Nothing here yet. Find a mod on Modrinth or drop a .jar file here.',
    'Ищу…': 'Searching…', 'Ничего не найдено для этой версии.': 'Nothing found for this version.', 'Показать ещё': 'Show more', 'Моды для {0} ({1})': 'Mods for {0} ({1})', 'Установить': 'Install', 'Ставлю…': 'Installing…', 'Готово': 'Done',
    '{0} установлен вместе с зависимостями ({1}).': '{0} installed with its dependencies ({1}).', '{0} установлен.': '{0} installed.', '{0} · {1} загрузок': '{0} · {1} downloads',
    'Моды · {0} · {1}': 'Mods · {0} · {1}', 'Открыть папку': 'Open folder', 'Добавить файл': 'Add file', 'Нужны файлы .jar': 'Only .jar files work here',
    'Каталог': 'Catalog', 'Каталог модов': 'Mod catalog', 'Мои моды ({0})': 'My mods ({0})', 'Название мода, например Sodium': 'Mod name, for example Sodium', 'Сортировка': 'Sort by',
    'Популярные': 'Most downloaded', 'По совпадению': 'Best match', 'Любимые': 'Most followed', 'Новые': 'Newest', 'Недавно обновлённые': 'Recently updated', 'Все категории': 'All categories',
    'Оптимизация': 'Optimization', 'Приключения': 'Adventure', 'Декор': 'Decoration', 'Снаряжение': 'Equipment', 'Еда': 'Food', 'Механики': 'Game mechanics', 'Библиотеки': 'Libraries', 'Магия': 'Magic', 'Мобы': 'Mobs', 'Хранение': 'Storage', 'Технологии': 'Technology', 'Транспорт': 'Transport', 'Полезное': 'Utility', 'Генерация мира': 'World generation',
    'Установлен': 'Installed', 'Найдено: {0}': 'Found: {0}', 'Для {0} ({1}) ничего не нашлось. Попробуй другой запрос или категорию.': 'Nothing found for {0} ({1}). Try another search or category.', 'Каталог не загрузился: {0}': 'The catalog did not load: {0}',
    'Моды выключены, игра запустится без них.': 'Mods are off, the game will start without them.', 'Включить моды': 'Turn mods on', 'Перетащи сюда свои .jar-файлы': 'Drop your .jar files here', 'Пока пусто. Загляни в каталог.': 'Nothing here yet. Take a look at the catalog.', 'Открыть каталог': 'Open catalog',
    'Открыть на Modrinth': 'Open on Modrinth', 'Автор: {0}': 'Author: {0}', 'Скачиваний: {0}': 'Downloads: {0}', 'Обновлён: {0}': 'Updated: {0}', 'Модов добавлено: {0}': 'Mods added: {0}',
    'Файл занят. Закрой игру и попробуй снова.': 'The file is in use. Close the game and try again.', 'Нет сборки «{0}» для {1} ({2}).': 'No build of “{0}” for {1} ({2}).', 'Мод заработает после перезапуска игры.': 'Restart the game to use the mod.',
    // ресурспаки
    'Архив повреждён.': 'The archive is damaged.',
    'Ресурспаки': 'Resource packs', 'Каталог ресурспаков': 'Resource pack catalog', 'Мои ресурспаки': 'My resource packs', '{0} ({1})': '{0} ({1})', 'Название ресурспака, например Faithful': 'Pack name, for example Faithful', 'Перетащи сюда свои ресурспаки (.zip)': 'Drop your resource packs here (.zip)', 'Нужны файлы .zip': 'Only .zip files work here',
    'Как в оригинале': 'Vanilla-like', 'Реализм': 'Realistic', 'Минимализм': 'Simplistic', 'Тематические': 'Themed', 'Улучшения': 'Tweaks', 'Интерфейс': 'Interface', 'Блоки': 'Blocks', 'Предметы': 'Items', 'Существа': 'Entities', 'Небо и природа': 'Environment', 'Для PvP': 'Combat', 'Звуки': 'Audio', 'Шрифты': 'Fonts', 'Странные': 'Cursed',
    '{0} установлен и включён.': '{0} is installed and turned on.', '{0} установлен. Включи его в настройках игры: «Наборы ресурсов».': '{0} is installed. Turn it on in the game settings under “Resource Packs”.', 'Этому ресурспаку нужны моды: {0}.': 'This resource pack needs mods: {0}.', 'Нет версии «{0}» для {1}.': 'No version of “{0}” for {1}.',
    'Куда устанавливать': 'Where to install', 'Для {0} ничего не нашлось. Попробуй другой запрос или категорию.': 'Nothing found for {0}. Try another search or category.', 'Добавлено: {0}': 'Added: {0}', 'Выше': 'Move up', 'Верхние ресурспаки перекрывают нижние.': 'Packs at the top override the ones below.',
    'Сначала закрой игру или поменяй ресурспаки в её настройках.': 'Close the game first, or change resource packs in its settings.', 'Выбери ресурспаки': 'Choose resource packs',
    // друзья
    'Друзья': 'Friends', 'Добавить друга': 'Add friend', 'Моя карточка': 'My card', 'Сервер не указан': 'No server set', 'Проверяю сервер…': 'Checking server…', 'Сервер не отвечает': 'Server is not responding', 'Сейчас на сервере': 'On the server now', 'Сервер работает · игроков: {0} из {1}': 'Server is up · players: {0} of {1}',
    'Играть вместе': 'Play together', 'Здесь пока никого нет. Добавь друга по нику или попроси у него карточку.': 'Nobody here yet. Add a friend by nickname or ask for their card.', 'Список хранится только на твоём компьютере. Статус виден, если у друга указан сервер.': 'The list is stored only on your computer. Status shows when a friend has a server set.',
    'Ник друга': 'Friend’s nickname', 'Сервер': 'Server', 'Заметка': 'Note', 'Карточка друга': 'Friend’s card', 'Например, Саша из школы': 'For example, Alex from school', 'Добавить': 'Add', 'Сохранено.': 'Saved.', '{0} теперь в друзьях.': '{0} is now your friend.', 'Изменить друга': 'Edit friend',
    'Карточка друга, если он её прислал': 'Friend’s card, if they sent one', 'Сервер, где вы играете (необязательно)': 'Server you play on (optional)', 'Заметка (необязательно)': 'Note (optional)', 'Удалить {0} из друзей?': 'Remove {0} from friends?', 'Друг исчезнет только из твоего списка.': 'They disappear only from your list.',
    'Мой сервер': 'My server', 'Отправь код другу. Он вставит его в «Добавить друга».': 'Send the code to a friend. They paste it into “Add friend”.', 'Сервер, где ты играешь (необязательно)': 'Server you play on (optional)', 'Скопировать код': 'Copy code', 'Код скопирован. Отправь его другу.': 'Code copied. Send it to your friend.',
    'Играть вместе: {0}': 'Play together: {0}', 'Во что играть': 'What to play', 'Обычная игра ({0})': 'Regular game ({0})', 'Версия сервера: {0}': 'Server version: {0}', 'Версия игры должна подходить серверу.': 'The game version must match the server.', 'Подключиться': 'Connect', 'Игра уже запущена. Сначала закрой её.': 'The game is already running. Close it first.',
    'Сервер сейчас не отвечает. Игра запустится, но подключиться может не получиться.': 'The server is not responding. The game will start, but connecting may fail.', 'Ты играешь без лицензии: на официальные и лицензионные серверы зайти не получится.': 'You play without a license: official and licensed servers will not let you in.',
    'Неправильный адрес сервера.': 'Invalid server address.', 'Этот друг уже есть в списке.': 'This friend is already in the list.', 'В списке уже 100 друзей.': 'The list already has 100 friends.', 'Это не карточка друга. Скопируй код целиком.': 'This is not a friend card. Copy the whole code.',
    // 1.6.0
    '{0} МБ': '{0} MB',
    'Галерея': 'Gallery', 'Скриншоты': 'Screenshots', 'Миры': 'Worlds', 'Скриншотов пока нет. Нажми F2 в игре.': 'No screenshots yet. Press F2 in the game.', 'Миров пока нет. Создай мир в игре, и он появится здесь.': 'No worlds yet. Create one in the game and it will appear here.',
    'Показать в папке': 'Show in folder', 'Скриншот перемещён в корзину.': 'Screenshot moved to the Recycle Bin.', 'Сделать копию': 'Back up', 'Копирую…': 'Copying…', 'Восстановить': 'Restore', 'Папка с копиями': 'Backups folder', 'Мир удалён, остались копии': 'World deleted, backups remain',
    'копий: {0}': 'backups: {0}', 'играли {0}': 'played {0}', 'Копия мира «{0}» сохранена.': 'Backup of “{0}” saved.', 'Копии мира «{0}»': 'Backups of “{0}”', 'Копия вернётся отдельным миром рядом с нынешним. Ничего не перезапишется.': 'The backup returns as a separate world next to the current one. Nothing gets overwritten.', 'Мир восстановлен: «{0}».': 'World restored: “{0}”.',
    'Файл не найден. Обнови список.': 'File not found. Refresh the list.', 'Сначала закрой игру: мир сейчас меняется, и копия может испортиться.': 'Close the game first: the world is changing and the backup could be damaged.', 'Перед сменой версии сохранил копии миров: {0}.': 'Backed up worlds before changing the version: {0}.',
    'в игре {0}': 'played {0}', '{0} мин': '{0} min', '{0} ч {1} мин': '{0} h {1} min',
    'Поделиться': 'Share', 'Поделиться сборкой': 'Share build', 'Сборка VersusLauncher': 'VersusLauncher build', 'Открыть сборку': 'Open build', 'Открыть файл': 'Open file', 'Сборка сохранена в «{0}». Отправь этот файл другу.': 'Build saved to “{0}”. Send this file to a friend.', 'Свои моды в файл не входят: {0}.': 'Your own mods are not included: {0}.',
    'Сборка «{0}» добавлена.': 'Build “{0}” added.', 'Сборка «{0}» добавлена, ставлю моды: {1}…': 'Build “{0}” added, installing mods: {1}…', 'Моды установлены: {0}.': 'Mods installed: {0}.', 'Не нашлись: {0}.': 'Not found: {0}.', 'Это не файл сборки VersusLauncher.': 'This is not a VersusLauncher build file.',
    'Случайный образ': 'Random outfit', 'Сохранить образ': 'Save outfit', 'Снять всё': 'Take everything off', 'Название образа': 'Outfit name', 'Например, Ледяной маг': 'For example, Ice mage', 'Введи название образа.': 'Enter an outfit name.', 'Образ «{0}» сохранён.': 'Outfit “{0}” saved.', 'Удалить образ «{0}»': 'Delete outfit “{0}”', 'Сначала надень что-нибудь.': 'Put something on first.', 'Можно сохранить до 12 образов. Удали лишний.': 'You can save up to 12 outfits. Delete one first.',
    'Можно надеть до {0} предметов из одной вкладки.': 'You can wear up to {0} items from one tab.', 'Цвет: {0}': 'Colour: {0}', 'Перекрасить: {0}': 'Recolour: {0}', 'Обычный цвет': 'Original colour', 'Оттенок {0}': 'Hue {0}', 'Скорость анимации': 'Animation speed', 'Спокойно': 'Calm', 'Обычная скорость': 'Normal speed', 'Быстро': 'Fast',
    'Нажми на предмет, чтобы перекрасить': 'Click an item to recolour it',
    // сборки
    'Выживание': 'Survival', 'С друзьями на всё лето': 'All summer with friends', 'Строительство': 'Building',
    'Сборки': 'Builds', 'Создать сборку': 'Create a build', 'Создать': 'Create', 'Новая сборка': 'New build', 'Изменить сборку': 'Edit build', 'Создай первую сборку': 'Create your first build', 'Выбери версию, добавь моды и свой фон.': 'Pick a version, add mods and your own background.',
    'Название сборки': 'Build name', 'Подпись': 'Caption', 'Необязательно, например «Выживание с друзьями»': 'Optional, for example “Survival with friends”', 'Версия Minecraft': 'Minecraft version', 'Загрузчик модов': 'Mod loader', 'Без модов': 'No mods',
    'Иконка': 'Icon', 'Логотип': 'Logo', 'Фон': 'Background', 'Своя картинка': 'Your own image', 'Выбрать картинку': 'Choose image', 'Обычный логотип Minecraft': 'Default Minecraft logo', 'Обычный фон Minecraft': 'Default Minecraft background', 'Убрать': 'Remove',
    'Без модов · модов: {0}': 'No mods', '{0} · модов: {1}': '{0} · mods: {1}', 'Сборка «{0}» создана. Добавь моды из каталога.': 'Build “{0}” is ready. Add mods from the catalog.', 'Сборка сохранена.': 'Build saved.',
    'Удалить сборку «{0}»?': 'Delete build “{0}”?', 'Сборка вместе с её мирами и модами переместится в корзину Windows.': 'The build moves to the Recycle Bin together with its worlds and mods.', 'Сборка перемещена в корзину.': 'Build moved to the Recycle Bin.', 'Папка': 'Folder',
    'Подбираю моды для {0}…': 'Finding mods for {0}…', 'Моды перенесены: {0}.': 'Mods moved: {0}.', 'Для новой версии нет: {0}.': 'Not available for the new version: {0}.', 'Куда ставить моды': 'Where to install mods', 'Обычная игра': 'Regular game',
    'Сборка не найдена.': 'Build not found.', 'Введи название сборки.': 'Enter a build name.', 'Выбери версию Minecraft.': 'Choose a Minecraft version.', 'Неизвестный загрузчик.': 'Unknown loader.', 'Подойдёт картинка PNG, JPG, WEBP или GIF.': 'Use a PNG, JPG, WEBP or GIF image.', 'Картинка больше 30 МБ. Выбери поменьше.': 'The image is over 30 MB. Choose a smaller one.', 'Картинка не найдена. Выбери её ещё раз.': 'The image was not found. Choose it again.', 'Сначала закрой игру.': 'Close the game first.', 'Выбери картинку': 'Choose an image', 'Картинки': 'Images', 'Сервер не отдаёт файл по частям.': 'The server does not support partial downloads.', 'Файл не найден: {0}': 'File not found: {0}',
    // профили
    'У каждого профиля свои миры и моды.': 'Each profile has its own worlds and mods.', 'Добавить без лицензии': 'Add unlicensed profile', 'Лицензия': 'Licensed', 'Без лицензии': 'Unlicensed', 'Выбран': 'Selected', 'Выбрать': 'Select', 'Изменить': 'Edit',
    'Удалить профиль «{0}»?': 'Delete profile “{0}”?', 'Профиль исчезнет из лаунчера. Папка с мирами останется на диске.': 'The profile leaves the launcher. Its worlds stay on your disk.',
    // настройки
    'Память, разрешение и моды настраиваются на главной.': 'Memory, resolution and mods are on the Home page.', 'Язык': 'Language', 'Язык лаунчера. Язык игры меняется в самой игре.': 'Launcher language. The game has its own language setting.',
    'Показывать выбранную косметику в игре.': 'Show the chosen cosmetics in the game.',
    'Скрывать лаунчер во время игры': 'Hide launcher while playing', 'Окно вернётся, когда игра закроется.': 'The window returns when the game closes.', 'Показывать снапшоты': 'Show snapshots', 'Тестовые версии появятся в полном списке и новостях.': 'Test versions appear in the full list and in the news.',
    'Плавные анимации': 'Smooth animations', 'Выключи, если компьютер слабый.': 'Turn off on slow computers.', 'Автоматически: официальная сборка для каждой версии.': 'Automatic: the official build for each version.', 'Выбрать файл': 'Choose file',
    'Папка лаунчера': 'Launcher folder', 'Открыть': 'Open', 'Проверить файлы': 'Check files', 'Перепроверит Minecraft {0}, докачает повреждённое и запустит игру.': 'Checks Minecraft {0}, repairs damaged files and starts the game.', 'Проверить': 'Check',
    'Журнал игры': 'Game log', 'Пригодится, если игра закрывается с ошибкой.': 'Useful if the game crashes.', 'Обучение': 'Tutorial', 'Короткая экскурсия по лаунчеру.': 'A short tour of the launcher.', 'Пройти снова': 'Take it again',
    // о лаунчере, новости
    'Сайт Minecraft': 'Minecraft website', 'Купить лицензию': 'Buy a license', 'Пройти обучение': 'Take the tour', 'Политика использования': 'Terms of use',
    'Новости Minecraft': 'Minecraft news', 'Свежая официальная лента. Mojang публикует её на английском.': 'The latest from the official feed.', 'Загружаю…': 'Loading…', 'Все': 'All', 'Версии': 'Versions', 'Другие игры': 'Other games', 'Обновить': 'Refresh', 'Новости обновлены.': 'News updated.', 'Здесь пока пусто.': 'Nothing here yet.',
    // первый запуск
    'Добро пожаловать в VersusLauncher': 'Welcome to VersusLauncher', 'Перед началом прочитай политику использования.': 'Please read the terms of use first.', 'Выйти': 'Quit', 'Принимаю': 'I agree',
    'Показать, что здесь где?': 'Want a quick tour?', 'Мини-обучение займёт меньше минуты. Его можно пропустить, а потом пройти в настройках.': 'It takes less than a minute. You can skip it and take it later from Settings.', 'Пропустить': 'Skip', 'Начать обучение': 'Start tour', '{0} из {1}': '{0} of {1}', 'Назад': 'Back', 'Далее': 'Next',
    // косметика
    'Укрась персонажа. Косметику видишь только ты, в том числе на серверах.': 'Dress up your character. Only you see the cosmetics, on servers too.', 'Спина': 'Back', 'Голова': 'Head', 'Спутники': 'Companions', 'Аура': 'Aura',
    'Потяни, чтобы повернуть': 'Drag to rotate', 'Снять: {0}': 'Take off: {0}', 'Косметика выключена.': 'Cosmetics are off.', 'Включить': 'Turn on',
    'Косметика работает в версиях 1.16.5–1.21.11, а выбрана {0}.': 'Cosmetics work in 1.16.5–1.21.11, but {0} is selected.', 'Выбрать 1.21.11': 'Switch to 1.21.11', 'Для косметики нужен Fabric.': 'Cosmetics need Fabric.',
    'Готово: косметика появится в Minecraft {0}. Нажми F5 в игре, чтобы увидеть себя.': 'All set for Minecraft {0}. Press F5 in the game to see yourself.', 'Включил Fabric: косметика работает через него.': 'Fabric is on: cosmetics need it.',
    'Косметика появится после перезапуска игры.': 'Restart the game to see the cosmetics.',
    // этапы
    'Проверяю файлы': 'Checking files', 'Скачиваю Minecraft': 'Downloading Minecraft',
    '{0} из {1} МБ · {2} МБ/с · осталось меньше минуты': '{0} of {1} MB · {2} MB/s · less than a minute left', '{0} из {1} МБ · {2} МБ/с · осталось {3} мин': '{0} of {1} MB · {2} MB/s · {3} min left', '{0} из {1} МБ · {2} МБ/с · осталось {3} ч': '{0} of {1} MB · {2} MB/s · {3} h left',
    '{0} из {1} МБ': '{0} of {1} MB', '{0} МБ/с': '{0} MB/s', '{0} · {1} · осталось меньше минуты': '{0} · {1} · less than a minute left', '{0} · {1} · осталось {2} мин': '{0} · {1} · {2} min left', '{0} · {1} · осталось {2} ч': '{0} · {1} · {2} h left',
    'Связь прервалась на {0}%. Продолжу сам, ничего не потеряется': 'Connection lost at {0}%. It will continue by itself, nothing is lost',
    'Соединение оборвалось': 'Connection lost', 'На диске закончилось место. Освободи его и нажми «Играть» снова.': 'The disk is full. Free up some space and press Play again.', 'Сервер {0} не отвечает (код {1}). Скачанное сохранено — попробуй позже.': 'Server {0} is not responding (code {1}). Your download is saved, try again later.', 'Нет связи с {0}. Скачанное сохранено — проверь интернет и попробуй снова.': 'Cannot reach {0}. Your download is saved: check your internet and try again.',
    'Проверяю аккаунт': 'Checking account', 'Проверяю версию': 'Checking version', 'Скачиваю файлы игры': 'Downloading game files', 'Готовлю Java': 'Preparing Java', 'Устанавливаю Fabric': 'Installing Fabric', 'Устанавливаю OptiFine': 'Installing OptiFine', 'Запускаю': 'Starting',
    'Скачиваю Forge': 'Downloading Forge', 'Скачиваю библиотеки Forge': 'Downloading Forge libraries', 'Устанавливаю Forge — это займёт пару минут': 'Installing Forge, this takes a couple of minutes',
    // ошибки
    'Не хватает файлов: {0}. Нажми «Проверить файлы» в настройках.': 'Files are missing: {0}. Use “Check files” in Settings.', 'OptiFine для {0} ещё не скачан.': 'OptiFine for {0} is not downloaded yet.', 'Для этой системы нет подходящей Java ({0}). Укажи свою Java в настройках.': 'No suitable Java for this system ({0}). Choose your own Java in Settings.',
    'Установщик завершился с кодом {0}': 'The installer exited with code {0}', 'Fabric не поддерживает Minecraft {0}. Нужна версия 1.14 или новее.': 'Fabric does not support Minecraft {0}. It needs 1.14 or newer.', 'Forge для Minecraft {0} не найден. Выбери другую версию.': 'No Forge for Minecraft {0}. Choose another version.',
    'Установщик Forge для {0} недоступен.': 'The Forge installer for {0} is unavailable.', 'Для Minecraft {0} нет автоматического установщика Forge.': 'Forge has no automatic installer for Minecraft {0}.', 'Forge: файл {0} не прошёл проверку.': 'Forge: file {0} failed verification.', 'Отменено': 'Cancelled',
    'Нет связи с {0} ({1})': 'Cannot reach {0} ({1})', 'Файл повреждён при загрузке: {0}': 'File was damaged while downloading: {0}', 'Сервер не отвечает: {0}': 'Server is not responding: {0}', 'Версия {0} не найдена. Проверь подключение к интернету.': 'Version {0} was not found. Check your internet connection.',
    'Вход отменён.': 'Sign-in cancelled.', 'Вход не удался.': 'Sign-in failed.', 'Страница входа Microsoft не открылась. Проверь интернет.': 'The Microsoft sign-in page did not open. Check your internet connection.', 'Microsoft отклонила вход. Войди в аккаунт ещё раз.': 'Microsoft rejected the sign-in. Please sign in again.',
    'Не удалось войти в Xbox Live.': 'Could not sign in to Xbox Live.', 'К аккаунту Microsoft не привязан профиль Xbox. Создай его на xbox.com и попробуй снова.': 'This Microsoft account has no Xbox profile. Create one at xbox.com and try again.', 'Xbox Live недоступен в стране этого аккаунта.': 'Xbox Live is not available in this account’s country.', 'Это детский аккаунт: взрослый должен добавить его в семейную группу Microsoft.': 'This is a child account: an adult must add it to a Microsoft family group.', 'Xbox Live отклонил вход.': 'Xbox Live rejected the sign-in.',
    'Сервис Minecraft отклонил вход (код {0}).': 'Minecraft services rejected the sign-in (code {0}).', 'На этом аккаунте нет купленной Minecraft: Java Edition.': 'This account does not own Minecraft: Java Edition.', 'Не удалось получить профиль Minecraft (код {0}).': 'Could not get the Minecraft profile (code {0}).', 'Сессия закончилась. Войди в аккаунт Microsoft ещё раз.': 'Your session expired. Sign in with Microsoft again.',
    'Недопустимое значение: {0}': 'Invalid value: {0}', 'Профиль не найден': 'Profile not found', 'Введи название профиля.': 'Enter a profile name.', 'Ник: 3–16 символов, латинские буквы, цифры и «_».': 'Nickname: 3–16 characters, Latin letters, digits and “_”.', 'Нельзя удалить единственный профиль.': 'You cannot delete your only profile.',
    'Игра уже запускается.': 'The game is already starting.', 'Нет интернета — доступна только одиночная игра.': 'No internet: only singleplayer is available.',
    'Игре не хватило памяти. Измени «Выделение памяти» или закрой другие программы.': 'The game ran out of memory. Change “Memory” or close other programs.', 'Java не приняла аргументы JVM. Открой «…» и сбрось их к стандартным.': 'Java rejected the JVM arguments. Open “…” and reset them.', 'Моды несовместимы между собой или не хватает зависимостей. Отключи недавно добавленные.': 'Mods conflict or dependencies are missing. Turn off the ones you added recently.', 'Видеодрайвер не поддерживает OpenGL. Обнови драйвер видеокарты.': 'The video driver does not support OpenGL. Update your graphics driver.', 'Не найдена Java. Проверь путь к Java в настройках.': 'Java was not found. Check the Java path in Settings.', 'Подробности — в журнале игры.': 'See the game log for details.',
    'Новость не найдена.': 'Article not found.', 'Неизвестная папка.': 'Unknown folder.', 'Ссылка заблокирована.': 'Link blocked.', 'Выбери моды': 'Choose mods', 'Моды': 'Mods', 'Выбери javaw.exe': 'Choose javaw.exe', 'Нужен файл javaw.exe или java.exe.': 'Choose javaw.exe or java.exe.', 'Неизвестная команда': 'Unknown command',
    'Недопустимое имя файла.': 'Invalid file name.', 'Недопустимый мод.': 'Invalid mod.', 'Нет сборки для {0} ({1}).': 'No build for {0} ({1}).',
  };
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = Object.entries(EN).filter(([k]) => k.includes('{0}')).sort((x, y) => y[0].length - x[0].length).map(([k, v]) => [new RegExp(`^${esc(k).replace(/\\\{\d\\\}/g, '([\\s\\S]+?)')}$`), v]);

  /** Перевод готовой строки. Незнакомый текст (ники, названия модов) возвращается как есть. */
  function translate(s, lang) {
    if (lang !== 'en' || !/[а-яё]/i.test(s)) return s;
    const key = s.trim();
    if (Object.hasOwn(EN, key)) return s.replace(key, () => EN[key]);
    for (const [re, v] of patterns) {
      const m = key.match(re);
      if (m) return v.replace(/\{(\d)\}/g, (_x, i) => translate(m[+i + 1], lang));
    }
    // Многострочные сообщения (ошибка + журнал) переводим построчно.
    return s.includes('\n') ? s.split('\n').map((l) => translate(l, lang)).join('\n') : s;
  }
  root.translate = translate;
})(typeof module === 'object' ? module.exports : (window.i18n = {}));
