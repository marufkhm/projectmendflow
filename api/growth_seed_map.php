<?php
/**
 * Карта блоков и тем ветки Product Manager (п. 5.13 assistant-research).
 * Понятия (3–5 на тему) добавляет конвейер; здесь — только структура карты.
 */

function growthSeedTopic(string $code, string $name, array $opts = []): array
{
    return array_merge([
        'code'              => $code,
        'name'              => $name,
        'layer'             => 'pro',
        'importance'        => 0.75,
        'interactivity'     => 'low',
        'pf_allowed'        => 1,
        'concepts'          => [],
    ], $opts);
}

/** @return array{blocks: list, edges: list} */
function growthSeedMapBlocks(): array
{
    $t = 'growthSeedTopic';
    $blocks = [
        [
            'code'        => 'pm.b01_role',
            'title'       => 'Роль и основы',
            'description' => 'Кто такой PM, жизненный цикл продукта, продуктовое мышление и место PM в команде.',
            'topics'      => [
                $t('pm.b01.pm_role', 'Кто такой PM и чем отличается от проджекта и владельца продукта'),
                $t('pm.b01.lifecycle', 'Жизненный цикл продукта'),
                $t('pm.b01.thinking', 'Продуктовое мышление и ценность'),
                $t('pm.b01.team', 'PM в команде: разработка, дизайн, аналитика, маркетинг'),
            ],
        ],
        [
            'code'        => 'pm.b02_discovery',
            'title'       => 'Discovery и исследование пользователей',
            'description' => 'Интервью, JTBD, персоны, CJM, опросы, юзабилити и синтез инсайтов.',
            'topics'      => [
                $t('pm.b02.interviews', 'Проблемные интервью', ['importance' => 0.9]),
                $t('pm.b02.jtbd', 'Jobs To Be Done'),
                $t('pm.b02.personas', 'Персоны и сегменты'),
                $t('pm.b02.cjm', 'Customer Journey Map'),
                $t('pm.b02.surveys', 'Опросы'),
                $t('pm.b02.usability', 'Юзабилити-тесты'),
                $t('pm.b02.synthesis', 'Синтез инсайтов', ['importance' => 0.85]),
            ],
        ],
        [
            'code'        => 'pm.b03_value',
            'title'       => 'Проблема, ценность, MVP',
            'description' => 'Формулировка проблемы, ценностное предложение, гипотезы, MVP и product-market fit.',
            'topics'      => [
                $t('pm.b03.problem', 'Формулировка проблемы'),
                $t('pm.b03.vpc', 'Ценностное предложение и Value Proposition Canvas'),
                $t('pm.b03.hypothesis', 'Продуктовые гипотезы'),
                $t('pm.b03.mvp', 'MVP и его виды'),
                $t('pm.b03.pmf', 'Product-market fit'),
            ],
        ],
        [
            'code'        => 'pm.b04_market',
            'title'       => 'Рынок и конкуренты',
            'description' => 'TAM/SAM/SOM, конкурентный анализ, позиционирование, тренды и PEST.',
            'topics'      => [
                $t('pm.b04.tam', 'TAM / SAM / SOM'),
                $t('pm.b04.competitors', 'Конкурентный анализ'),
                $t('pm.b04.positioning', 'Позиционирование'),
                $t('pm.b04.trends', 'Тренды и PEST'),
            ],
        ],
        [
            'code'        => 'pm.b05_strategy',
            'title'       => 'Стратегия и видение',
            'description' => 'Видение, OKR, North Star, бизнес-модели и Lean Canvas.',
            'topics'      => [
                $t('pm.b05.vision', 'Видение и миссия продукта'),
                $t('pm.b05.strategy', 'Продуктовая стратегия'),
                $t('pm.b05.okr', 'OKR'),
                $t('pm.b05.north_star', 'North Star Metric'),
                $t('pm.b05.business_model', 'Бизнес-модели и Lean Canvas'),
            ],
        ],
        [
            'code'        => 'pm.b06_unit_economics',
            'title'       => 'Юнит-экономика и монетизация',
            'description' => 'LTV, CAC, payback, маржинальность, модели монетизации и ценообразование.',
            'topics'      => [
                $t('pm.b06.ltv_cac', 'LTV, CAC, payback', ['importance' => 0.85]),
                $t('pm.b06.margin', 'Маржинальность и юнит-экономика'),
                $t('pm.b06.monetization', 'Модели монетизации'),
                $t('pm.b06.pricing', 'Ценообразование'),
            ],
        ],
        [
            'code'        => 'pm.b07_metrics',
            'title'       => 'Метрики и аналитика',
            'description' => 'AARRR, воронки, когорты, дашборды, SQL для PM, качественные и количественные данные.',
            'topics'      => [
                $t('pm.b07.aarrr', 'Пиратские метрики AARRR', ['importance' => 0.9]),
                $t('pm.b07.funnels', 'Воронки'),
                $t('pm.b07.cohorts', 'Когорты и удержание'),
                $t('pm.b07.dashboards', 'Продуктовые метрики и дашборды'),
                $t('pm.b07.sql', 'Основы SQL для PM'),
                $t('pm.b07.qual_quant', 'Качественные и количественные данные'),
            ],
        ],
        [
            'code'        => 'pm.b08_experiments',
            'title'       => 'Эксперименты и A/B-тесты',
            'description' => 'Дизайн эксперимента, статистика для PM, ловушки тестов и интерпретация.',
            'topics'      => [
                $t('pm.b08.design', 'Гипотеза и дизайн эксперимента'),
                $t('pm.b08.stats', 'Статистика для PM: значимость, мощность, размер выборки'),
                $t('pm.b08.traps', 'Ловушки: подглядывание, SRM, эффект новизны'),
                $t('pm.b08.decision', 'Интерпретация и решение'),
            ],
        ],
        [
            'code'        => 'pm.b09_prioritization',
            'title'       => 'Приоритизация и roadmap',
            'description' => 'RICE, ICE, MoSCoW, Kano, opportunity scoring, форматы roadmap и бэклог.',
            'topics'      => [
                $t('pm.b09.frameworks', 'RICE, ICE, MoSCoW, Kano', ['importance' => 0.9]),
                $t('pm.b09.opportunity', 'Opportunity scoring'),
                $t('pm.b09.roadmap', 'Форматы roadmap (Now / Next / Later, по результатам)'),
                $t('pm.b09.backlog', 'Управление бэклогом', ['importance' => 0.8]),
            ],
        ],
        [
            'code'        => 'pm.b10_delivery',
            'title'       => 'Требования и delivery',
            'description' => 'User stories, PRD, Scrum, Kanban, оценка и технический долг.',
            'topics'      => [
                $t('pm.b10.stories', 'User stories и критерии приёмки'),
                $t('pm.b10.prd', 'PRD'),
                $t('pm.b10.scrum', 'Scrum'),
                $t('pm.b10.kanban', 'Kanban'),
                $t('pm.b10.estimation', 'Оценка и планирование'),
                $t('pm.b10.tech_debt', 'Работа с техническим долгом'),
            ],
        ],
        [
            'code'        => 'pm.b11_ux_tech',
            'title'       => 'UX и техническая грамотность',
            'description' => 'UX, прототипирование, доступность, API и данные, дизайн-система.',
            'topics'      => [
                $t('pm.b11.ux', 'Основы UX и прототипирование'),
                $t('pm.b11.a11y', 'Доступность'),
                $t('pm.b11.stack', 'Как устроены API, клиент и сервер, данные'),
                $t('pm.b11.design_system', 'Работа с дизайн-системой'),
            ],
        ],
        [
            'code'        => 'pm.b12_growth',
            'title'       => 'Запуск и рост',
            'description' => 'GTM, релизы, онбординг, product-led growth, удержание и отток.',
            'topics'      => [
                $t('pm.b12.gtm', 'Go-to-market'),
                $t('pm.b12.launch', 'Запуск и релизы'),
                $t('pm.b12.activation', 'Онбординг и активация'),
                $t('pm.b12.plg', 'Growth loops и product-led growth'),
                $t('pm.b12.retention', 'Удержание и отток'),
            ],
        ],
        [
            'code'        => 'pm.b13_stakeholders',
            'title'       => 'Работа со стейкхолдерами и командой',
            'description' => 'Карта стейкхолдеров, ритуалы, документация, этика и риски продукта.',
            'topics'      => [
                $t('pm.b13.map', 'Карта стейкхолдеров'),
                $t('pm.b13.rituals', 'Продуктовые ритуалы'),
                $t('pm.b13.docs', 'Продуктовая документация'),
                $t('pm.b13.ethics', 'Этика и риски продукта'),
            ],
        ],
        [
            'code'        => 'pm.soft',
            'title'       => 'Надпрофессиональные навыки',
            'description' => 'Soft skills по рамке «Россия — страна возможностей».',
            'topics'      => [
                $t('soft.questioning', 'Умение задавать вопросы и интервьюировать', ['layer' => 'soft', 'pf_allowed' => 0, 'importance' => 0.8]),
                $t('soft.stakeholders', 'Коммуникация со стейкхолдерами', ['layer' => 'soft', 'pf_allowed' => 0, 'importance' => 0.75]),
                $t('soft.negotiation', 'Переговоры и умение сказать «нет»', ['layer' => 'soft', 'pf_allowed' => 0]),
                $t('soft.storytelling', 'Презентация решений и сторителлинг', ['layer' => 'soft', 'pf_allowed' => 0]),
                $t('soft.facilitation', 'Фасилитация встреч', ['layer' => 'soft', 'pf_allowed' => 0]),
                $t('soft.feedback', 'Обратная связь', ['layer' => 'soft', 'pf_allowed' => 0]),
                $t('soft.conflict', 'Работа с конфликтом', ['layer' => 'soft', 'pf_allowed' => 0]),
                $t('soft.leadership', 'Лидерство без полномочий', ['layer' => 'soft', 'pf_allowed' => 0]),
                $t('soft.planning', 'Планирование и самоорганизация', ['layer' => 'soft', 'pf_allowed' => 0]),
                $t('soft.uncertainty', 'Решения в неопределённости', ['layer' => 'soft', 'pf_allowed' => 0]),
            ],
        ],
        [
            'code'        => 'pm.meta',
            'title'       => 'Навык учиться',
            'description' => 'Мета-слой: самооценка, регулярность, повторения в срок (в уровень профессии не входит).',
            'topics'      => [
                $t('meta.calibration', 'Точность самооценки', ['layer' => 'meta', 'pf_allowed' => 0, 'importance' => 0.5]),
                $t('meta.regularity', 'Регулярность занятий', ['layer' => 'meta', 'pf_allowed' => 0, 'importance' => 0.5]),
                $t('meta.reviews', 'Повторения в срок', ['layer' => 'meta', 'pf_allowed' => 0, 'importance' => 0.5]),
            ],
        ],
    ];

    $edges = [
        ['pm.b02.interviews', 'pm.b02.synthesis', 'prereq', 0.9],
        ['pm.b02.synthesis', 'pm.b03.problem', 'prereq', 1.0],
        ['pm.b03.problem', 'pm.b09.frameworks', 'prereq', 1.0],
        ['pm.b09.frameworks', 'pm.b09.backlog', 'prereq', 0.8],
        ['pm.b03.problem', 'pm.b08.design', 'prereq', 0.8],
        ['pm.b07.aarrr', 'pm.b08.design', 'prereq', 1.0],
        ['pm.b07.aarrr', 'pm.b06.ltv_cac', 'prereq', 1.0],
        ['soft.questioning', 'pm.b02.interviews', 'similar', 0.6],
        ['soft.stakeholders', 'pm.b13.map', 'similar', 0.5],
        ['soft.stakeholders', 'pm.b09.frameworks', 'similar', 0.4],
    ];

    return ['blocks' => $blocks, 'edges' => $edges];
}
