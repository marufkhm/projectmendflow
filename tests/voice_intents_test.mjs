// S7-M1: разбор голосовых команд и диктовки. Запуск: node tests/voice_intents_test.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const V = require('../js/voice-intents.js');

let passed = 0, failed = 0;
function eq(name, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { passed++; return; }
  failed++; console.log(`  FAIL ${name}\n    ждали ${w}\n    вышло ${g}`);
}
const p = t => V.parse(t);
const nav = (view, label) => ({ type: 'navigate', view, label });

// Навигация: глагол, без глагола, обращение, вежливость, регистр, ё, английский.
eq('открой чаты', p('Открой чаты'), nav('chatsView', 'Чаты'));
eq('перейди в сеть', p('перейди в сеть'), nav('connectView', 'Сеть'));
eq('обращение и пожалуйста', p('Mendflow, перейди в сеть, пожалуйста'), nav('connectView', 'Сеть'));
eq('просто «лента»', p('лента'), nav('workspaceView', 'Лента'));
eq('покажи вакансии', p('Покажи вакансии'), nav('internshipsView', 'Карьера'));
eq('мой профиль', p('мой профиль'), nav('clientProfileView', 'Профиль'));
eq('открой раздел события', p('открой раздел события'), nav('eventsView', 'События'));
eq('точка в конце', p('Открой проекты.'), nav('projectsView', 'Проекты'));
eq('open chats', p('open chats'), nav('chatsView', 'Чаты'));
eq('помощь — раздел', p('помощь'), nav('helpView', 'Помощь'));
eq('все разделы распознаются', V.SECTIONS.every(s => p('открой ' + s.words[0]).view === s.view), true);

// Пост: текст сохраняет регистр и знаки.
eq('создай пост', p('Создай пост Ищу команду на хакатон!'), { type: 'post', text: 'Ищу команду на хакатон!' });
eq('напиши пост с двоеточием', p('напиши пост: Привет, мир'), { type: 'post', text: 'Привет, мир' });
eq('пост с текстом', p('создай пост с текстом всем привет'), { type: 'post', text: 'всем привет' });
eq('пустой пост', p('Создай пост'), { type: 'post', text: '' });
eq('новая публикация', p('новая публикация Сдал экзамен'), { type: 'post', text: 'Сдал экзамен' });
eq('new post', p('new post hello world'), { type: 'post', text: 'hello world' });

// Поиск и помощник.
eq('найди', p('Найди Python разработчиков'), { type: 'search', query: 'Python разработчиков' });
eq('найдите', p('найдите Анну'), { type: 'search', query: 'Анну' });
eq('найди без запроса', p('найди'), { type: 'search', query: '' });
eq('спроси помощника', p('спроси помощника как сменить пароль?'), { type: 'ask', text: 'как сменить пароль?' });
eq('спроси помощника без вопроса', p('спроси помощника'), nav('helpView', 'Помощь'));
eq('«найдиш» — не поиск', p('найдиш').type, 'unknown');

// Тема, чтение, служебные.
eq('тёмная тема', p('Тёмная тема'), { type: 'theme', mode: 'dark' });
eq('светлая тема', p('включи светлую тему'), { type: 'theme', mode: 'light' });
eq('смени тему', p('смени тему'), { type: 'theme', mode: 'toggle' });
eq('прочитай ответ', p('прочитай ответ'), { type: 'read' });
eq('что ты умеешь', p('Что ты умеешь?'), { type: 'help' });
eq('стоп', p('стоп'), { type: 'cancel' });
eq('отправь', p('отправь'), { type: 'submit' });
eq('пусто', p('  '), { type: 'empty' });
eq('только обращение', p('Mendflow'), { type: 'empty' });
eq('непонятное', p('абракадабра'), { type: 'unknown', text: 'абракадабра' });
eq('HTML не исполняется — просто текст', p('<img src=x onerror=alert(1)>').type, 'unknown');

// Диктовка.
const d = V.applyDictation;
eq('запятая и вопрос', d('привет запятая как дела вопросительный знак'), 'Привет, как дела?');
eq('новая строка и точка', d('первая строка точка новая строка вторая'), 'Первая строка.\nВторая');
eq('«точками» не трогаем', d('ставим точками'), 'Ставим точками');
eq('восклицательный', d('ура восклицательный знак'), 'Ура!');
eq('двоеточие', d('список двоеточие хлеб'), 'Список: хлеб');
eq('заглавная после точки', d('раз точка два'), 'Раз. Два');
eq('пустая строка', d(''), '');

console.log(`voice_intents_test: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
