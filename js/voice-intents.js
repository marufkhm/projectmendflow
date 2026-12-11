/* Sprint 7, S7-M1 (Маруф): разбор голосовых команд.
   Чистые функции без DOM: одинаково работают в браузере (window.MfVoiceIntents)
   и в Node для тестов (tests/voice_intents_test.mjs).
   На вход — строка, которую вернуло распознавание речи браузера. */
(function (root) {
  'use strict';

  // Раздел → синонимы (в нужных падежах). Порядок важен: длинные фразы раньше коротких.
  var SECTIONS = [
    { view: 'clientProfileView', label: 'Профиль', words: ['мой профиль', 'моя страница', 'профиль', 'профайл', 'my profile', 'profile'] },
    { view: 'workspaceView', label: 'Лента', words: ['ленту', 'лента', 'ленте', 'главную', 'главная', 'новости', 'feed', 'home'] },
    { view: 'connectView', label: 'Сеть', words: ['сеть', 'сети', 'людей', 'люди', 'друзей', 'друзья', 'знакомства', 'network', 'people', 'friends'] },
    { view: 'chatsView', label: 'Чаты', words: ['чаты', 'чат', 'сообщения', 'переписку', 'переписка', 'мессенджер', 'chats', 'messages'] },
    { view: 'projectsView', label: 'Проекты', words: ['проекты', 'проект', 'projects'] },
    { view: 'internshipsView', label: 'Карьера', words: ['карьеру', 'карьера', 'вакансии', 'стажировки', 'работу', 'career', 'jobs'] },
    { view: 'eventsView', label: 'События', words: ['события', 'мероприятия', 'ивенты', 'events'] },
    { view: 'coursesView', label: 'Курсы', words: ['курсы', 'курс', 'courses'] },
    { view: 'growthView', label: 'Развитие', words: ['развитие', 'growth'] },
    { view: 'prepView', label: 'Подготовка', words: ['подготовку', 'подготовка', 'экзамен', 'prep'] },
    { view: 'ideasView', label: 'Идеи', words: ['идеи', 'доску идей', 'ideas'] },
    { view: 'helpView', label: 'Помощь', words: ['помощь', 'справку', 'справка', 'поддержку', 'поддержка', 'help', 'support'] },
  ];

  var NAV_VERBS = ['открой', 'открыть', 'откройте', 'перейди в', 'перейди на', 'перейти в', 'перейти на', 'перейди к',
    'покажи', 'показать', 'зайди в', 'зайди на', 'иди в', 'иди на', 'включи', 'go to', 'open', 'show'];
  var WAKE = ['mendflow', 'менд флоу', 'мендфлоу', 'менд', 'эй менд'];

  function normalize(text) {
    return String(text == null ? '' : text)
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[«»"“”]/g, '')
      .replace(/[.!?…]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Убирает обращение «Mendflow, …» и вежливые слова в начале.
  function stripPrefix(t) {
    var changed = true;
    while (changed) {
      changed = false;
      for (var i = 0; i < WAKE.length; i++) {
        var w = WAKE[i];
        if (t === w) return '';
        if (t.indexOf(w + ' ') === 0 || t.indexOf(w + ',') === 0) { t = t.slice(w.length).replace(/^[,\s]+/, ''); changed = true; }
      }
      var m = t.match(/^(пожалуйста|please|давай|ну)[,\s]+/);
      if (m) { t = t.slice(m[0].length); changed = true; }
    }
    return t.replace(/[,\s]+пожалуйста$/, '').trim();
  }

  function findSection(phrase) {
    var p = phrase.replace(/^(раздел|страницу|вкладку|section)\s+/, '').trim();
    for (var i = 0; i < SECTIONS.length; i++) {
      var s = SECTIONS[i];
      for (var j = 0; j < s.words.length; j++) {
        if (p === s.words[j]) return s;
      }
    }
    return null;
  }

  // Исходный регистр нужен для текста поста и поиска: режем по длине нормализованного префикса.
  function tailOf(original, match) {
    var rest = String(original).trim().replace(/^[^\wА-Яа-яЁё]+/, '');
    var words = match.trim().split(/\s+/).length;
    var parts = rest.split(/\s+/);
    return parts.slice(words).join(' ').replace(/^[:,\-–—\s]+/, '').trim();
  }

  function parse(raw) {
    var original = String(raw == null ? '' : raw).trim();
    var t = stripPrefix(normalize(original));
    // Префикс в исходной строке, чтобы tailOf считал слова от начала команды.
    var origCmd = original;
    var prefixWords = normalize(original).split(' ').length - (t ? t.split(' ').length : 0);
    if (prefixWords > 0) origCmd = original.split(/\s+/).slice(prefixWords).join(' ');

    if (!t) return { type: 'empty' };

    if (/^(стоп|отмена|отмени|хватит|закрой голос|закрыть|выход|cancel|stop)$/.test(t)) return { type: 'cancel' };
    if (/^(что ты умеешь|что умеешь|какие (есть )?команды|список команд|команды|голосовые команды|what can you do|commands)$/.test(t)) return { type: 'help' };

    var m;
    if ((m = t.match(/^(темная тема|включи темную тему|темный режим|dark mode|dark theme)$/))) return { type: 'theme', mode: 'dark' };
    if ((m = t.match(/^(светлая тема|включи светлую тему|светлый режим|light mode|light theme)$/))) return { type: 'theme', mode: 'light' };
    if (/^(смени тему|переключи тему|поменяй тему|другая тема|toggle theme)$/.test(t)) return { type: 'theme', mode: 'toggle' };

    if (/^(прочитай|прочти|озвучь|зачитай|read)( (ответ|это|вслух|выделенное|страницу|aloud|it))?$/.test(t)) return { type: 'read' };
    if (/^(замолчи|тише|stop reading)$/.test(t)) return { type: 'silence' };

    // Пост: «создай пост …», «напиши пост: …», «новая публикация …».
    if ((m = t.match(/^((создай|создать|напиши|написать|опубликуй|новый|новая|new|write|create)( новый| новую)? (пост|публикацию|публикация|запись|post))( с текстом| текст)?(?=[\s:,]|$)/))) {
      return { type: 'post', text: tailOf(origCmd, m[0]) };
    }

    // Вопрос помощнику.
    if ((m = t.match(/^((спроси|спросить|задай вопрос|вопрос) (помощника|помощнику|поддержку|поддержке|ассистента|ассистенту)|ask (the )?(assistant|support))(?=[\s:,]|$)/))) {
      var q = tailOf(origCmd, m[0]);
      return q ? { type: 'ask', text: q } : { type: 'navigate', view: 'helpView', label: 'Помощь' };
    }

    // Поиск.
    if ((m = t.match(/^(найди|найдите|найти|поищи|поиск|ищи|search( for)?|find)(?=[\s:,]|$)/))) {
      var query = tailOf(origCmd, m[0]);
      return query ? { type: 'search', query: query } : { type: 'search', query: '' };
    }

    // Навигация: «открой чаты», «перейди в сеть» или просто «чаты».
    for (var i = 0; i < NAV_VERBS.length; i++) {
      var v = NAV_VERBS[i];
      if (t.indexOf(v + ' ') === 0) {
        var sec = findSection(t.slice(v.length + 1));
        if (sec) return { type: 'navigate', view: sec.view, label: sec.label };
      }
    }
    var bare = findSection(t);
    if (bare) return { type: 'navigate', view: bare.view, label: bare.label };

    if (/^(отправь|отправить|опубликовать|send|submit)$/.test(t)) return { type: 'submit' };

    return { type: 'unknown', text: original };
  }

  // Диктовка: произнесённые знаки препинания превращаются в символы.
  var PUNCT = [
    ['вопросительный знак|question mark', '?'],
    ['восклицательный знак|exclamation mark', '!'],
    ['точка с запятой|semicolon', ';'],
    ['запятая|comma', ','],
    ['двоеточие|colon', ':'],
    ['точка|full stop|period', '.'],
    ['тире|dash', ' —'],
    ['новая строка|с новой строки|new line', '\n'],
  ];
  function applyDictation(raw) {
    var s = String(raw == null ? '' : raw).trim();
    for (var i = 0; i < PUNCT.length; i++) {
      // Только целые слова: «точками» не трогаем. Пробел перед знаком убираем.
      var re = new RegExp('\\s*(?:^|\\s)(?:' + PUNCT[i][0] + ')(?=\\s|$)', 'gi');
      var rep = PUNCT[i][1];
      s = s.replace(re, rep === '\n' ? '\n' : rep + ' ');
    }
    s = s.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/ ([.,!?;:])/g, '$1').trim();
    // Заглавная буква в начале и после конца предложения.
    s = s.replace(/(^|[.!?]\s+|\n)([a-zа-яё])/g, function (_, p, c) { return p + c.toUpperCase(); });
    return s;
  }

  var EXAMPLES = [
    'Открой чаты',
    'Перейди в сеть',
    'Найди Python',
    'Создай пост Ищу команду на хакатон',
    'Спроси помощника как сменить пароль',
    'Тёмная тема',
    'Прочитай ответ',
    'Что ты умеешь',
  ];

  var api = { parse: parse, normalize: normalize, applyDictation: applyDictation, SECTIONS: SECTIONS, EXAMPLES: EXAMPLES };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MfVoiceIntents = api;
})(typeof window !== 'undefined' ? window : this);
