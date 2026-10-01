<?php
/**
 * growth_block1_lib.php — блок 1 «Роль и основы».
 *
 * Тексты источников: вступительные абзацы Википедии (CC BY-SA 4.0),
 * снятые 2026-10-01 и лежащие в api/data/growth_block1_sources.json.
 * Карточки — пересказ и перевод с цитатой-опорой, не дословная копия статьи.
 * Это же фикстура гоняет ворота без живого LLM.
 */

require_once __DIR__ . '/growth_quality_lib.php';

function growthBlock1SourcePath(): string
{
    return __DIR__ . '/data/growth_block1_sources.json';
}

/** @return array<string,array{title:string,url:string,lang:string,text:string}> */
function growthBlock1Sources(): array
{
    $raw = file_get_contents(growthBlock1SourcePath());
    if ($raw === false) {
        throw new RuntimeException('Нет api/data/growth_block1_sources.json');
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        throw new RuntimeException('Повреждён файл источников блока 1');
    }
    return $data;
}

function growthBlock1Attribution(array $doc): string
{
    return 'Источник: Википедия, «' . $doc['title'] . '». Авторы Википедии, лицензия CC BY-SA 4.0. '
        . $doc['url'] . '. Переведено и сокращено. Этот перевод доступен по лицензии CC BY-SA 4.0.';
}

/** @return array{critic:array,cross:array} */
function growthBlock1ModelPass(): array
{
    $scores = [];
    foreach (GROWTH_CRITIC_KEYS as $key) {
        $scores[$key] = 5;
    }
    return [
        'critic' => $scores,
        'cross'  => ['scores' => $scores, 'key_agrees' => true],
    ];
}

/**
 * @param array<string,string> $evidence
 * @return array<string,mixed>
 */
function growthBlock1Concept(
    string $code,
    string $name,
    string $topic,
    string $sourceKey,
    string $problem,
    string $concept,
    string $example,
    string $mistake,
    array $evidence
): array {
    return [
        'target' => 'concept',
        'topic_code' => $topic,
        'source_key' => $sourceKey,
        'payload' => [
            'code' => $code,
            'name' => $name,
            'problem' => $problem,
            'concept' => $concept,
            'example' => $example,
            'typical_mistake' => $mistake,
        ],
        'evidence' => $evidence,
        'derivation' => 'summary',
    ] + growthBlock1ModelPass();
}

/**
 * @param list<array{id:string,text:string,correct?:bool}> $options
 * @return array<string,mixed>
 */
function growthBlock1Quiz(
    string $topic,
    string $sourceKey,
    string $conceptCode,
    string $type,
    string $prompt,
    array $options,
    array $evidence,
    string $blindId
): array {
    return [
        'target' => 'item',
        'topic_code' => $topic,
        'source_key' => $sourceKey,
        'payload' => [
            'type' => $type,
            'prompt' => $prompt,
            'options' => $options,
            'concept_code' => $conceptCode,
            'bloom_level' => $type === 'recall' ? 1 : 2,
            'difficulty_elo' => 0,
        ],
        'evidence' => $evidence,
        'derivation' => 'summary',
        'blind_answers' => [$blindId, $blindId],
    ] + growthBlock1ModelPass();
}

/**
 * Дописывает лицензию и ссылку источника. Фикстура не ходит в сеть:
 * страницы уже сняты, url_ok оставляем истинным.
 *
 * @param array<string,mixed> $candidate
 * @param array<string,array{title:string,url:string,text:string}> $sources
 * @return array<string,mixed>
 */
function growthBlock1Prepare(array $candidate, array $sources): array
{
    $doc = $sources[$candidate['source_key']] ?? null;
    if (!$doc) {
        throw new RuntimeException('Нет источника ' . ($candidate['source_key'] ?? ''));
    }
    $candidate['source_url'] = $doc['url'];
    $candidate['license_code'] = 'CC-BY-SA-4.0';
    $candidate['usage_mode'] = 'verbatim';
    $candidate['attribution_text'] = growthBlock1Attribution($doc);
    $candidate['url_ok'] = true;
    $candidate['prompt_version'] = GROWTH_CONTENT_PROMPT_VERSION;
    return $candidate;
}

/** @return list<array<string,mixed>> */
function growthBlock1Candidates(): array
{
    $role = 'pm.b01.pm_role';
    $life = 'pm.b01.lifecycle';
    $think = 'pm.b01.thinking';
    $team = 'pm.b01.team';

    $concepts = [
        growthBlock1Concept(
            'pm.b01.pm_role.who',
            'Кто такой менеджер по продукту',
            $role,
            'wiki_ru_pm',
            'Без отдельной роли команда спорит, кто отвечает за продукт целиком, а не за чужой кусок работы.',
            'Менеджер по продукту управляет продуктом: решает, какие новые продукты нужны, смотрит на рынок и собирает требования.',
            'В сервисе записи к врачу такой человек решает, что пациент должен успеть записаться за две минуты, и проверяет, так ли это после релиза.',
            'Считать менеджера по продукту просто автором задач для разработки, без ответственности за рынок и результат.',
            [
                'problem' => 'человек, управляющий продуктом',
                'concept' => 'отвечающий за создание новых продуктов, анализ рынка',
                'example' => 'формирование требований к продукту',
                'typical_mistake' => 'анализ рынка, ассортиментную политику',
            ]
        ),
        growthBlock1Concept(
            'pm.b01.pm_role.vs_project',
            'Чем PM отличается от менеджера проекта',
            $role,
            'wiki_en_project',
            'Проект заканчивается, а продукт остаётся. Если смешать роли, успехом считают сданный срок, даже когда людям продукт не нужен.',
            'У проекта заданы объём, начало и окончание. Менеджер по продукту отвечает за результат продукта, а не только за то, что работы закрыты в дату.',
            'Запуск оплаты в приложении — проект с датой. Вопрос «платят ли люди через месяц» остаётся у менеджера по продукту и после этой даты.',
            'Закрыть проект в срок и отчитаться об успехе, не проверив, изменился ли результат для пользователя.',
            [
                'problem' => 'defined start and a defined finish',
                'concept' => 'defined scope, defined start and a defined finish',
                'example' => 'defined finish',
                'typical_mistake' => 'reduces the risk of overall failure',
            ]
        ),
        growthBlock1Concept(
            'pm.b01.pm_role.company_type',
            'Роль зависит от типа компании',
            $role,
            'wiki_ru_pm',
            'Одинаковая должность в стартапе и у дистрибьютора означает разный день: где-то это гипотезы, где-то ассортимент и цена.',
            'Что именно делает менеджер по продукту, зависит от типа компании: производитель, дистрибьютор, дилер, интегратор или стартап.',
            'В стартапе человек сам говорит с первыми пользователями. У дистрибьютора он чаще решает, какие позиции держать в ассортименте.',
            'Перенести должностную инструкцию из корпорации в стартап без изменений и ждать той же работы.',
            [
                'problem' => 'Функциональность менеджера по продукту напрямую зависит от типа компании',
                'concept' => 'производитель, дистрибьютор, дилер, системный интегратор, стартап',
                'example' => 'типа компании (производитель, дистрибьютор',
                'typical_mistake' => 'напрямую зависит от типа компании',
            ]
        ),
        growthBlock1Concept(
            'pm.b01.lifecycle.span',
            'Жизненный цикл как срок на рынке',
            $life,
            'wiki_ru_lifecycle',
            'Команда планирует только запуск и забывает, что продукт потом стареет и уходит с рынка.',
            'Жизненный цикл — это время, пока товар обращается на рынке: от выхода до ухода.',
            'Приложение для студенческого билета запускают в сентябре. Через несколько лет вуз меняет учёт, и продукт снимают — это тоже часть цикла, а не «провал релиза».',
            'Назвать провалом закономерный уход продукта, у которого закончился спрос, и не запланировать замену.',
            [
                'problem' => 'заканчивая его уходом с рынка',
                'concept' => 'период времени, в течение которого товар обращается на рынке, начиная с момента выхода его на рынок и заканчивая его уходом с рынка',
                'example' => 'момента выхода его на рынок',
                'typical_mistake' => 'уходом с рынка',
            ]
        ),
        growthBlock1Concept(
            'pm.b01.lifecycle.stages',
            'Стадии от замысла до рынка',
            $life,
            'wiki_ru_pmgmt',
            'Если видеть только разработку, решения о запуске и маркетинге принимаются в последний день.',
            'Управление продуктом покрывает планирование, разработку, запуск и маркетинг на всех стадиях жизненного цикла.',
            'Сначала формулируют, кому нужен сервис, потом собирают первую версию, затем открывают её группе и только после этого тратят деньги на привлечение.',
            'Начать с рекламы, не пройдя стадию, где проверяют, нужен ли продукт вообще.',
            [
                'problem' => 'на всех стадиях их жизненного цикла',
                'concept' => 'планированием, разработкой, запуском или маркетингом продуктов на всех стадиях их жизненного цикла',
                'example' => 'запуском или маркетингом продуктов',
                'typical_mistake' => 'выводу на рынок специфического продукта',
            ]
        ),
        growthBlock1Concept(
            'pm.b01.lifecycle.outcomes',
            'Ответственность за результат продукта',
            $life,
            'wiki_en_pm',
            'Список выпущенных функций не говорит, стал ли продукт лучше для людей и для компании.',
            'Менеджер по продукту держит стратегию продукта, описывает требования и отвечает за итог, а не только за факт выпуска.',
            'Выпустили тёмную тему. Итог — не «экран готов», а то, пользуются ли ей вечером и не выросла ли нагрузка на поддержку.',
            'Считать релиз успехом только потому, что функции вышли в срок.',
            [
                'problem' => 'manage feature releases',
                'concept' => 'own the product strategy behind a product',
                'example' => 'specify its functional requirements',
                'typical_mistake' => 'ultimately responsible for product outcomes',
            ]
        ),
        growthBlock1Concept(
            'pm.b01.thinking.value',
            'Ценность: качество сервиса и деньги компании',
            $think,
            'wiki_ru_pm',
            'Можно улучшать то, что команде интересно, и не сдвинуть ни удобство человека, ни выручку.',
            'Менеджер по продукту думает, как компании зарабатывать больше, одновременно делая сервис качественнее.',
            'Сократили шаги оплаты. Людям проще заплатить, а компания видит рост выручки, а не только «красивый экран».',
            'Улучшать внутренний процесс, который пользователь не замечает и который не меняет ни качество сервиса, ни деньги.',
            [
                'problem' => 'улучшая качество сервиса',
                'concept' => 'думает, как компании зарабатывать больше денег, улучшая качество сервиса',
                'example' => 'приводят к росту выручки или прибыли компании',
                'typical_mistake' => 'зарабатывать больше денег, улучшая качество сервиса',
            ]
        ),
        growthBlock1Concept(
            'pm.b01.thinking.change',
            'Изменение услуги, которое видно в деньгах',
            $think,
            'wiki_ru_pm',
            'Идеи без связи с выручкой или прибылью невозможно сравнить между собой.',
            'Полезное изменение — это изменение самой услуги, после которого растут выручка или прибыль.',
            'Напоминание о повторной записи поднимает число визитов. Это изменение услуги, а не новый слоган на главной.',
            'Объявить ценностью новый слоган, если человек получает от сервиса то же самое.',
            [
                'problem' => 'росту выручки или прибыли компании',
                'concept' => 'изменения в поставляемой услуге, которые приводят к росту выручки или прибыли компании',
                'example' => 'поставляемой услуге, которые приводят к росту выручки',
                'typical_mistake' => 'приводят к росту выручки или прибыли',
            ]
        ),
        growthBlock1Concept(
            'pm.b01.thinking.audience',
            'Сначала аудитория, потом продукт',
            $think,
            'wiki_ru_pmgmt',
            'Маркетинг и продукт легко меняются местами: один рассказывает о том, чего нет, другой строит то, что некому нужно.',
            'Менеджер по продукту изучает аудиторию, чтобы менять продукт. Маркетолог изучает продукт, чтобы влиять на аудиторию.',
            'Студенты бросают регистрацию на шаге телефона. Продукт убирает этот шаг. Маркетинг потом объясняет, что запись стала короче, а не придумывает шаг заново.',
            'Сначала написать рекламный текст, а потом подгонять под него продукт.',
            [
                'problem' => 'влиять на аудиторию',
                'concept' => 'первый изучает аудиторию, чтобы влиять на продукт, а второй изучает продукт, чтобы влиять на аудиторию',
                'example' => 'изучает аудиторию, чтобы влиять на продукт',
                'typical_mistake' => 'изучает продукт, чтобы влиять на аудиторию',
            ]
        ),
        growthBlock1Concept(
            'pm.b01.team.functions',
            'PM координирует разработку, данные и дизайн',
            $team,
            'wiki_en_pm',
            'Если каждый отдел оптимизирует свою очередь, продукт разъезжается: дизайн обещает одно, разработка делает другое, аналитика считает третье.',
            'Менеджер по продукту координирует работу других функций: инженеров, тех, кто работает с данными, и дизайнеров.',
            'На экране записи дизайнер упрощает форму, разработка убирает лишний запрос, аналитик проверяет, что доля успешных записей выросла. Связывает это один человек.',
            'Поставить задачи трём отделам разными письмами и не свести их к одному результату.',
            [
                'problem' => 'coordinate work done by many other functions',
                'concept' => 'software engineers, data scientists, and product designers',
                'example' => 'coordinate work done by many other functions (like software engineers, data scientists, and product designers)',
                'typical_mistake' => 'many other functions',
            ]
        ),
        growthBlock1Concept(
            'pm.b01.team.commercial',
            'Рядом продажи, маркетинг и поддержка',
            $team,
            'wiki_ru_pm',
            'Продукт, который не слышит продажи и поддержку, чинит не то, на что жалуются люди.',
            'Менеджер по продукту постоянно работает с продажами, маркетингом, поддержкой и производством, а не только с разработкой.',
            'Поддержка видит, что люди не находят кнопку отмены. Это попадает в ближайшее изменение продукта, а не остаётся в чате поддержки.',
            'Считать поддержку «чужим отделом» и не смотреть их обращения.',
            [
                'problem' => 'технической поддержкой',
                'concept' => 'Активно взаимодействует с продажами, маркетингом, технической поддержкой, производством',
                'example' => 'продажами, маркетингом, технической поддержкой',
                'typical_mistake' => 'взаимодействует с продажами, маркетингом',
            ]
        ),
        growthBlock1Concept(
            'pm.b01.team.not_doing_all',
            'Не делает чужую работу руками',
            $team,
            'wiki_en_project',
            'Когда менеджер сам рисует, кодит и продаёт, координации не остаётся, а результат никто не собирает.',
            'Человек, который ведёт работу, редко сам выполняет все действия, из которых складывается результат: он держит ход и взаимодействие сторон.',
            'Менеджер по продукту не подменяет дизайнера на макете. Он говорит, какую задачу пользователь не может решить, и принимает макет по этой задаче.',
            'Забрать у дизайна макет «чтобы быстрее» и тем самым потерять человека, который умеет это делать.',
            [
                'problem' => 'seldom participates directly in the activities that produce the result',
                'concept' => 'maintain the progress, mutual interaction and tasks of various parties',
                'example' => 'seldom participates directly',
                'typical_mistake' => 'activities that produce the result',
            ]
        ),
    ];

    $opt = function (string $id, string $text, bool $correct = false): array {
        return ['id' => $id, 'text' => $text, 'correct' => $correct];
    };

    $items = [
        growthBlock1Quiz(
            $role, 'wiki_ru_pm', 'pm.b01.pm_role.who', 'quiz',
            'За что отвечает менеджер по продукту по определению этой роли?',
            [
                $opt('a', 'За продукт, новые продукты и анализ рынка', true),
                $opt('b', 'Только за срок сдачи одного проекта'),
                $opt('c', 'Только за макеты экранов'),
                $opt('d', 'Только за рекламный бюджет'),
            ],
            [
                'prompt' => 'отвечающий за создание новых продуктов, анализ рынка',
                'key' => 'создание новых продуктов, анализ рынка',
            ],
            'a'
        ),
        growthBlock1Quiz(
            $role, 'wiki_en_project', 'pm.b01.pm_role.vs_project', 'which_method',
            'У работы заданы объём, начало и конец. Как называется роль, которая за это отвечает?',
            [
                $opt('a', 'Менеджер проекта', true),
                $opt('b', 'Менеджер по продукту'),
                $opt('c', 'Дизайнер продукта'),
                $opt('d', 'Аналитик данных'),
            ],
            [
                'prompt' => 'defined scope, defined start and a defined finish',
                'key' => 'project manager',
            ],
            'a'
        ),
        growthBlock1Quiz(
            $role, 'wiki_en_project', 'pm.b01.pm_role.vs_project', 'find_error',
            'Где ошибка: «Проект не имеет окончания, поэтому менеджер проекта отвечает за итог продукта и после закрытия работ»?',
            [
                $opt('a', 'Ошибки нет, так и есть'),
                $opt('b', 'У проекта как раз есть окончание', true),
                $opt('c', 'Ошибка в слове «продукт» — его не существует'),
                $opt('d', 'Ошибка в том, что работы нельзя закрывать'),
            ],
            [
                'prompt' => 'defined start and a defined finish',
                'key' => 'defined finish',
            ],
            'b'
        ),
        growthBlock1Quiz(
            $life, 'wiki_ru_lifecycle', 'pm.b01.lifecycle.span', 'quiz',
            'Что такое жизненный цикл товара?',
            [
                $opt('a', 'Срок на рынке от выхода до ухода', true),
                $opt('b', 'Только день публичного запуска'),
                $opt('c', 'Только срок разработки спринта'),
                $opt('d', 'Только срок действия договора'),
            ],
            [
                'prompt' => 'период времени, в течение которого товар обращается на рынке',
                'key' => 'выхода его на рынок и заканчивая его уходом с рынка',
            ],
            'a'
        ),
        growthBlock1Quiz(
            $life, 'wiki_ru_pmgmt', 'pm.b01.lifecycle.stages', 'quiz',
            'Какие стадии называет управление продуктом?',
            [
                $opt('a', 'План, разработка, запуск, маркетинг', true),
                $opt('b', 'Только написание кода'),
                $opt('c', 'Только найм команды'),
                $opt('d', 'Только закупка серверов'),
            ],
            [
                'prompt' => 'планированием, разработкой, запуском или маркетингом',
                'key' => 'планированием, разработкой, запуском или маркетингом продуктов',
            ],
            'a'
        ),
        growthBlock1Quiz(
            $think, 'wiki_ru_pm', 'pm.b01.thinking.value', 'recall',
            'Какую пару целей держит менеджер по продукту, когда думает о сервисе?',
            [
                $opt('a', 'Качество сервиса и заработок компании', true),
                $opt('b', 'Только число задач в спринте'),
                $opt('c', 'Только красоту презентации'),
                $opt('d', 'Только скорость найма'),
            ],
            [
                'prompt' => 'зарабатывать больше денег, улучшая качество сервиса',
                'key' => 'качество сервиса',
            ],
            'a'
        ),
        growthBlock1Quiz(
            $think, 'wiki_ru_pmgmt', 'pm.b01.thinking.audience', 'which_method',
            'Кто изучает аудиторию, чтобы менять сам продукт, а не сообщение о нём?',
            [
                $opt('a', 'Менеджер по продукту', true),
                $opt('b', 'Только маркетолог'),
                $opt('c', 'Только бухгалтер'),
                $opt('d', 'Только юрист'),
            ],
            [
                'prompt' => 'изучает аудиторию, чтобы влиять на продукт',
                'key' => 'влиять на продукт',
            ],
            'a'
        ),
        growthBlock1Quiz(
            $team, 'wiki_en_pm', 'pm.b01.team.functions', 'quiz',
            'Кого координирует менеджер по продукту вместе с разработкой и дизайном?',
            [
                $opt('a', 'Тех, кто работает с данными', true),
                $opt('b', 'Только охрану офиса'),
                $opt('c', 'Только курьеров склада'),
                $opt('d', 'Только внешнего аудитора'),
            ],
            [
                'prompt' => 'software engineers, data scientists, and product designers',
                'key' => 'data scientists',
            ],
            'a'
        ),
        growthBlock1Quiz(
            $team, 'wiki_ru_pm', 'pm.b01.team.commercial', 'quiz',
            'С какими функциями, кроме разработки, менеджер по продукту взаимодействует напрямую?',
            [
                $opt('a', 'Продажи, маркетинг и поддержка', true),
                $opt('b', 'Только с советом директоров'),
                $opt('c', 'Ни с кем, работает один'),
                $opt('d', 'Только с типографией'),
            ],
            [
                'prompt' => 'Активно взаимодействует с продажами, маркетингом, технической поддержкой',
                'key' => 'продажами, маркетингом, технической поддержкой',
            ],
            'a'
        ),
    ];

    $rubric = [
        'target' => 'rubric',
        'topic_code' => $role,
        'source_key' => 'wiki_en_project',
        'payload' => [
            'code' => 'pm.b01.role_diff',
            'title' => 'Чем менеджер по продукту отличается от менеджера проекта',
            'anchors' => [
                ['level' => 0, 'criterion' => 'различие', 'answer_text' => 'Это одна и та же роль, разницы нет.'],
                ['level' => 1, 'criterion' => 'различие', 'answer_text' => 'Менеджер по продукту ближе к бизнесу, а менеджер проекта ближе к срокам, без уточнения.'],
                ['level' => 2, 'criterion' => 'различие', 'answer_text' => 'Менеджер проекта ведёт работу с окончанием, менеджер по продукту смотрит на продукт шире.'],
                ['level' => 3, 'criterion' => 'различие', 'answer_text' => 'У проекта заданы объём, начало и окончание. Менеджер по продукту отвечает за итог продукта, а не только за закрытие работ в дату.'],
            ],
        ],
        'evidence' => [
            'title' => 'defined scope, defined start and a defined finish',
        ],
        'derivation' => 'summary',
        'blind_grades' => [0, 1, 2, 3],
    ] + growthBlock1ModelPass();

    $case = [
        'target' => 'case',
        'topic_code' => $think,
        'source_key' => 'wiki_en_glass',
        'payload' => [
            'context' => 'Google выпустил умные очки Glass: прототип показывали ограниченному кругу покупателей в США, затем устройство стало доступно шире.',
            'problem' => 'Очки показывали информацию перед глазами и снимали фото и видео. Вокруг этого возникли вопросы цены и частной жизни.',
            'method' => 'Компания продавала прототип квалифицированным «исследователям» Glass, а потом открыла продажи шире.',
            'result' => '15 января 2015 года Google объявил, что прекращает производить прототип Glass.',
            'what_went_wrong' => 'Продукт сняли в 2015 году после негативной реакции на цену и приватность: устройство критиковали из-за риска нарушить законы о частной жизни.',
        ],
        'evidence' => [
            'context' => 'Google started selling a prototype of Google Glass',
            'problem' => 'concerns that its use could violate existing privacy laws',
            'method' => 'selling a prototype of Google Glass to qualified',
            'result' => 'Google announced that it would stop producing the Google Glass prototype',
            'what_went_wrong' => 'after a backlash around price and privacy',
        ],
        'derivation' => 'summary',
    ] + growthBlock1ModelPass();

    return array_merge($concepts, [$rubric], $items, [$case]);
}
