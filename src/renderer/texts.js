'use strict';
window.TEXTS = {
  ru: {
  help: {
    forge: '<b>Forge</b> — загрузчик модов. Нужен для больших и старых модов. Первая установка занимает пару минут. Одновременно с Fabric не работает.',
    fabric: '<b>Fabric</b> — лёгкий и быстрый загрузчик модов. Работает с Minecraft 1.14 и новее. Нужен для косметики. Одновременно с Forge и OptiFine не работает.',
    optifine: '<b>OptiFine</b> повышает FPS и добавляет шейдеры. Скачивается с официального сайта: лаунчер откроет страницу и сам подхватит файл. Подходит для обычной игры и Forge.',
  },
  terms: `
<h3>1. Что это</h3><p>VersusLauncher — неофициальный лаунчер. Он не связан с Mojang и Microsoft и не одобрен ими. Minecraft — товарный знак Mojang Synergies AB. Файлы игры скачиваются с официальных серверов Mojang.</p>
<h3>2. Лицензия на игру</h3><p>Играя, ты соглашаешься с <a href="#" data-link="https://www.minecraft.net/ru-ru/eula">EULA Minecraft</a>. Мы рекомендуем купить игру и входить через Microsoft. Профиль без лицензии не даёт прав на игру, не заменяет покупку и не пускает на официальные серверы. Ответственность за его использование лежит на тебе.</p>
<h3>3. Твои данные</h3><p>Лаунчер не собирает статистику и не имеет своих серверов. Пароль Microsoft вводится только на странице Microsoft. Ключи входа хранятся на твоём компьютере в зашифрованном виде и удаляются вместе с профилем. Лаунчер обращается к Mojang, Microsoft, Forge, Fabric, Modrinth и OptiFine — у них действуют свои правила.</p>
<p>Список друзей хранится только у тебя. Чтобы показать скин, лаунчер спрашивает его у Mojang по нику, а чтобы показать статус — обращается к серверу, адрес которого указан у друга.</p>
<h3>4. Моды и косметика</h3><p>Моды создают другие люди, и они выполняются на твоём компьютере как обычные программы. Ставь их только из источников, которым доверяешь, и соблюдай их лицензии. Косметика лаунчера рисуется только на твоём экране и ничего не отправляет на серверы.</p>
<h3>5. Без гарантий</h3><p>Лаунчер предоставляется «как есть». Делай копии важных миров: авторы не отвечают за потерю данных.</p>`,
  tour: [
    { on: ['#verSelect'], title: 'Выбери версию', text: 'Здесь самые популярные версии. Кнопка «Показать ещё» откроет все остальные, а нужные файлы и Java скачаются сами.' },
    { on: ['#profSelect', '#manage'], title: 'Твой профиль', text: 'У каждого профиля свои миры и моды. В «Управлении профилями» можно войти с лицензией Microsoft или сменить ник.' },
    { on: ['#gamePanel'], title: 'Настройки игры', text: 'Разрешение, память и оконный режим. Для обычной игры хватает 4 ГБ, для больших сборок модов — 6–8 ГБ.' },
    { on: ['#extraPanel'], title: 'Моды и OptiFine', text: 'Включи Forge или Fabric, а затем нажми на папку: моды можно найти и поставить прямо из лаунчера.' },
    { on: ['[data-page=builds]'], title: 'Сборки', text: 'Собери свою версию игры: название, иконка, фон и моды. У каждой сборки свои миры.' },
    { on: ['[data-page=cosmetics]'], title: 'Косметика', text: 'Надевай сразу несколько предметов, перекрашивай их и сохраняй образы. Работает с Fabric, и видишь её только ты.' },
    { on: ['[data-page=player]'], title: 'Плеер', text: 'Закинь свои mp3, и музыка будет играть в лаунчере и во время игры. Выключается одной кнопкой.' },
    { on: ['#newsCard'], title: 'Новости', text: 'Что изменилось в выбранной версии. «Все новости» — официальная лента обновлений Minecraft.' },
    { on: ['#play'], title: 'Готово — играй!', text: 'Первый запуск скачивает игру, поэтому займёт несколько минут. Дальше всё открывается сразу.' },
  ],
  },
  en: {
  help: {
    forge: '<b>Forge</b> is a mod loader for big and older mods. The first install takes a couple of minutes. It does not work together with Fabric.',
    fabric: '<b>Fabric</b> is a light and fast mod loader for Minecraft 1.14 and newer. Cosmetics need it. It does not work together with Forge or OptiFine.',
    optifine: '<b>OptiFine</b> raises FPS and adds shaders. It comes from the official site: the launcher opens the page and picks up the file. Works with the plain game and Forge.',
  },
  terms: `
<h3>1. What this is</h3><p>VersusLauncher is an unofficial launcher. It is not affiliated with or approved by Mojang or Microsoft. Minecraft is a trademark of Mojang Synergies AB. Game files come from the official Mojang servers.</p>
<h3>2. Game license</h3><p>By playing you accept the <a href="#" data-link="https://www.minecraft.net/en-us/eula">Minecraft EULA</a>. We recommend buying the game and signing in with Microsoft. An unlicensed profile gives you no rights to the game, does not replace a purchase and cannot join official servers. You are responsible for using it.</p>
<h3>3. Your data</h3><p>The launcher collects no statistics and has no servers of its own. You enter your Microsoft password only on the Microsoft page. Sign-in keys are stored encrypted on your computer and are removed with the profile. The launcher contacts Mojang, Microsoft, Forge, Fabric, Modrinth and OptiFine, which have their own terms.</p>
<p>Your friends list is stored only on your computer. To show a skin the launcher asks Mojang by nickname, and to show the status it contacts the server address saved for that friend.</p>
<h3>4. Mods and cosmetics</h3><p>Mods are made by other people and run on your computer like any program. Install them only from sources you trust and respect their licenses. Launcher cosmetics are drawn only on your screen and send nothing to servers.</p>
<h3>5. No warranty</h3><p>The launcher is provided “as is”. Back up important worlds: the authors are not responsible for lost data.</p>`,
  tour: [
    { on: ['#verSelect'], title: 'Choose a version', text: 'Popular versions are here. “Show more” opens all the others. Game files and Java download by themselves.' },
    { on: ['#profSelect', '#manage'], title: 'Your profile', text: 'Each profile has its own worlds and mods. In “Manage profiles” you can sign in with Microsoft or change your nickname.' },
    { on: ['#gamePanel'], title: 'Game settings', text: 'Resolution, memory and windowed mode. 4 GB is enough for the plain game, big modpacks need 6–8 GB.' },
    { on: ['#extraPanel'], title: 'Mods and OptiFine', text: 'Turn on Forge or Fabric, then click the folder to find and install mods right in the launcher.' },
    { on: ['[data-page=builds]'], title: 'Builds', text: 'Make your own version of the game with a name, icon, background and mods. Each build has its own worlds.' },
    { on: ['[data-page=cosmetics]'], title: 'Cosmetics', text: 'Wear several items at once, recolour them and save outfits. They work with Fabric, and only you can see them.' },
    { on: ['[data-page=player]'], title: 'Player', text: 'Drop in your mp3 files and the music plays in the launcher and during the game. One button turns it off.' },
    { on: ['#newsCard'], title: 'News', text: 'What changed in the selected version. “All news” opens the official Minecraft feed.' },
    { on: ['#play'], title: 'All set, press Play!', text: 'The first launch downloads the game and takes a few minutes. After that it opens right away.' },
  ],
  },
};
