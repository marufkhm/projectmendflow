<?php
/**
 * growth_sources_lib.php — реестр источников библиотеки PM.
 * Лицензии и режимы хранения — docs/content-sources.md (проверено 2026-10-01).
 * vc.ru выключен: правила запрещают автоматический сбор.
 */

function growthContentUserAgent(): string
{
    return 'MendflowGrowth/1.0 (educational; admin@mendflow.us)';
}

/** @return list<array<string,mixed>> */
function growthContentSourceRegistry(): array
{
    $ua = growthContentUserAgent();
    $checked = '2026-10-01 00:00:00';
    $row = function (array $s) use ($ua, $checked): array {
        return $s + [
            'user_agent' => $ua,
            'terms_checked_at' => $checked,
            'enabled' => 1,
            'share_alike' => 0,
            'non_commercial' => 0,
            'rate_limit' => null,
            'terms_note' => null,
        ];
    };
    return [
        $row([
            'code' => 'gitlab_handbook', 'name' => 'GitLab Handbook',
            'homepage_url' => 'https://handbook.gitlab.com/',
            'fetch_kind' => 'git', 'fetch_url' => 'https://gitlab.com/gitlab-com/content-sites/handbook.git',
            'schedule' => '14d', 'license_code' => 'CC-BY-SA-4.0',
            'license_url' => 'https://creativecommons.org/licenses/by-sa/4.0/',
            'usage_mode' => 'verbatim', 'share_alike' => 1,
            'attribution_template' => 'Источник: GitLab Handbook, «{title}». Лицензия CC BY-SA 4.0. Переведено и сокращено.',
            'terms_note' => 'Значок CC BY-SA на странице. Товарные знаки GitLab не используем.',
        ]),
        $row([
            'code' => 'govuk_service_manual', 'name' => 'GOV.UK Service Manual',
            'homepage_url' => 'https://www.gov.uk/service-manual',
            'fetch_kind' => 'api', 'fetch_url' => 'https://www.gov.uk/api/search.json?filter_format=service_manual_guide',
            'schedule' => '14d', 'license_code' => 'OGL-UK-3.0',
            'license_url' => 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
            'usage_mode' => 'verbatim',
            'attribution_template' => 'Источник: GOV.UK Service Manual, «{title}». Contains public sector information licensed under the Open Government Licence v3.0. Переведено и сокращено.',
        ]),
        $row([
            'code' => 'govuk_ddat', 'name' => 'GOV.UK DDaT Capability Framework',
            'homepage_url' => 'https://ddat-capability-framework.service.gov.uk/',
            'fetch_kind' => 'api', 'fetch_url' => 'https://ddat-capability-framework.service.gov.uk/download/roles.csv',
            'schedule' => '14d', 'license_code' => 'OGL-UK-3.0',
            'license_url' => 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
            'usage_mode' => 'verbatim',
            'attribution_template' => 'Источник: GOV.UK DDaT, роль Product manager. Contains public sector information licensed under the Open Government Licence v3.0.',
        ]),
        $row([
            'code' => 'guides_18f', 'name' => '18F Guides',
            'homepage_url' => 'https://github.com/18F/guides',
            'fetch_kind' => 'git', 'fetch_url' => 'https://github.com/18F/guides',
            'schedule' => '14d', 'license_code' => 'CC0-1.0',
            'license_url' => 'https://creativecommons.org/publicdomain/zero/1.0/',
            'usage_mode' => 'verbatim',
            'attribution_template' => 'Источник: 18F Guides, «{title}». Общественное достояние США и CC0.',
            'terms_note' => 'Сайт guides.18f.gov не открывается, текст берём из GitHub.',
        ]),
        $row([
            'code' => 'usds_playbook', 'name' => 'US Digital Service Playbook',
            'homepage_url' => 'https://github.com/usds/playbook',
            'fetch_kind' => 'git', 'fetch_url' => 'https://github.com/usds/playbook',
            'schedule' => '14d', 'license_code' => 'CC0-1.0',
            'license_url' => 'https://creativecommons.org/publicdomain/zero/1.0/',
            'usage_mode' => 'verbatim',
            'attribution_template' => 'Источник: U.S. Digital Service Playbook, «{title}». Общественное достояние США и CC0.',
        ]),
        $row([
            'code' => 'wikipedia', 'name' => 'Википедия',
            'homepage_url' => 'https://www.wikipedia.org/',
            'fetch_kind' => 'api', 'fetch_url' => 'https://ru.wikipedia.org/w/api.php',
            'schedule' => '14d', 'rate_limit' => 'sequential', 'license_code' => 'CC-BY-SA-4.0',
            'license_url' => 'https://creativecommons.org/licenses/by-sa/4.0/',
            'usage_mode' => 'verbatim', 'share_alike' => 1,
            'attribution_template' => 'Источник: Википедия, «{title}». Авторы Википедии, лицензия CC BY-SA 4.0. {url}. Переведено и сокращено. Этот перевод доступен по лицензии CC BY-SA 4.0.',
            'terms_note' => 'User-Agent с контактом, запросы по одному.',
        ]),
        $row([
            'code' => 'scrum_guide', 'name' => 'Scrum Guide 2020',
            'homepage_url' => 'https://scrumguides.org/',
            'fetch_kind' => 'manual', 'fetch_url' => 'https://scrumguides.org/docs/scrumguide/v2020/2020-Scrum-Guide-Russian.pdf',
            'schedule' => '90d', 'license_code' => 'CC-BY-SA-4.0',
            'license_url' => 'https://creativecommons.org/licenses/by-sa/4.0/',
            'usage_mode' => 'verbatim', 'share_alike' => 1,
            'attribution_template' => 'Источник: The Scrum Guide (2020), Кен Швабер и Джефф Сазерленд. CC BY-SA 4.0.',
        ]),
        $row([
            'code' => 'kanban_guide', 'name' => 'Kanban Guide',
            'homepage_url' => 'https://kanbanguides.org/',
            'fetch_kind' => 'manual', 'fetch_url' => 'https://kanbanguides.org/',
            'schedule' => '90d', 'license_code' => 'CC-BY-SA-4.0',
            'license_url' => 'https://creativecommons.org/licenses/by-sa/4.0/',
            'usage_mode' => 'verbatim', 'share_alike' => 1,
            'attribution_template' => 'Источник: The Kanban Guide. Лицензия CC BY-SA 4.0. Переведено и сокращено.',
        ]),
        $row([
            'code' => 'open_practice_library', 'name' => 'Open Practice Library',
            'homepage_url' => 'https://openpracticelibrary.com/',
            'fetch_kind' => 'git', 'fetch_url' => 'https://github.com/openpracticelibrary/openpracticelibrary',
            'schedule' => '14d', 'license_code' => 'CC-BY-SA-4.0',
            'license_url' => 'https://creativecommons.org/licenses/by-sa/4.0/',
            'usage_mode' => 'verbatim', 'share_alike' => 1,
            'attribution_template' => 'Источник: Open Practice Library, «{title}». CC BY-SA 4.0. Переведено и сокращено.',
        ]),
        $row([
            'code' => 'liberating_structures', 'name' => 'Liberating Structures',
            'homepage_url' => 'https://www.liberatingstructures.com/',
            'fetch_kind' => 'manual', 'fetch_url' => 'https://www.liberatingstructures.com/',
            'schedule' => '30d', 'license_code' => 'CC-BY-SA-4.0',
            'license_url' => 'https://creativecommons.org/licenses/by-sa/4.0/',
            'usage_mode' => 'verbatim', 'share_alike' => 1,
            'attribution_template' => 'Источник: Liberating Structures, «{title}». CC BY-SA 4.0. Переведено и сокращено.',
        ]),
        $row([
            'code' => 'openstax', 'name' => 'OpenStax',
            'homepage_url' => 'https://openstax.org/',
            'fetch_kind' => 'api', 'fetch_url' => 'https://openstax.org/apps/cms/api/v2/pages/?type=books.Book&fields=title,license_name',
            'schedule' => '30d', 'license_code' => 'CC-BY-NC-SA-4.0',
            'license_url' => 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
            'usage_mode' => 'verbatim', 'share_alike' => 1, 'non_commercial' => 1,
            'attribution_template' => 'Источник: OpenStax, «{title}». CC BY-NC-SA 4.0. Переведено и сокращено. Mendflow некоммерческий.',
        ]),
        $row([
            'code' => 'shape_up', 'name' => 'Shape Up',
            'homepage_url' => 'https://basecamp.com/shapeup',
            'fetch_kind' => 'manual', 'fetch_url' => 'https://basecamp.com/shapeup',
            'schedule' => '90d', 'license_code' => 'COPYRIGHT', 'usage_mode' => 'summary_link',
            'attribution_template' => 'По мотивам Shape Up (37signals). Пересказ своими словами, не копия. {url}',
            'terms_note' => 'Только пересказ и короткая цитата.',
        ]),
        $row([
            'code' => 'intercom_pm', 'name' => 'Intercom on Product Management',
            'homepage_url' => 'https://www.intercom.com/',
            'fetch_kind' => 'manual', 'fetch_url' => 'https://www.intercom.com/blog/feed/',
            'schedule' => '30d', 'license_code' => 'COPYRIGHT', 'usage_mode' => 'summary_link',
            'attribution_template' => 'По мотивам материалов Intercom. Пересказ своими словами. {url}',
        ]),
        $row([
            'code' => 'atlassian_playbook', 'name' => 'Atlassian Team Playbook',
            'homepage_url' => 'https://www.atlassian.com/team-playbook',
            'fetch_kind' => 'manual', 'fetch_url' => 'https://www.atlassian.com/team-playbook',
            'schedule' => '30d', 'license_code' => 'COPYRIGHT', 'usage_mode' => 'summary_link',
            'attribution_template' => 'По мотивам Atlassian Team Playbook. Пересказ своими словами. {url}',
        ]),
        $row([
            'code' => 'sec_edgar', 'name' => 'SEC EDGAR',
            'homepage_url' => 'https://www.sec.gov/edgar',
            'fetch_kind' => 'api', 'fetch_url' => 'https://data.sec.gov/submissions/',
            'schedule' => '14d', 'rate_limit' => '10/s', 'license_code' => 'COPYRIGHT',
            'usage_mode' => 'summary_link',
            'attribution_template' => 'Факты из документа SEC. Тексты компаний — пересказ и короткая цитата. {url}',
            'terms_note' => 'Сайт SEC — общественное достояние; тексты документов принадлежат компаниям. User-Agent обязателен.',
        ]),
        $row([
            'code' => 'exp_platform', 'name' => 'exp-platform (Kohavi)',
            'homepage_url' => 'https://exp-platform.com/',
            'fetch_kind' => 'rss', 'fetch_url' => 'https://exp-platform.com/feed/',
            'schedule' => '14d', 'license_code' => 'COPYRIGHT', 'usage_mode' => 'summary_link',
            'attribution_template' => 'По мотивам статьи exp-platform. Пересказ своими словами. {url}',
        ]),
        $row([
            'code' => 'arxiv', 'name' => 'arXiv',
            'homepage_url' => 'https://arxiv.org/',
            'fetch_kind' => 'api', 'fetch_url' => 'https://export.arxiv.org/api/query',
            'schedule' => '14d', 'rate_limit' => '1/3s', 'license_code' => 'COPYRIGHT',
            'usage_mode' => 'summary_link',
            'attribution_template' => 'По мотивам препринта arXiv. Пересказ, если у статьи нет CC BY или CC0. {url}',
            'terms_note' => 'Дословно только статьи с license_code_override CC-BY или CC0.',
        ]),
        $row([
            'code' => 'habr', 'name' => 'Хабр',
            'homepage_url' => 'https://habr.com/',
            'fetch_kind' => 'rss', 'fetch_url' => 'https://habr.com/ru/rss/hubs/productpm/articles/',
            'schedule' => '7d', 'license_code' => 'COPYRIGHT', 'usage_mode' => 'link_only',
            'attribution_template' => 'Читать в оригинале: {title}. {url}',
            'terms_note' => 'Копирование запрещено. Храним только ссылку, заголовок и одну строку «о чём».',
        ]),
        $row([
            'code' => 'vc_ru', 'name' => 'vc.ru',
            'homepage_url' => 'https://vc.ru/',
            'fetch_kind' => 'manual', 'fetch_url' => 'https://vc.ru/',
            'schedule' => 'manual', 'license_code' => 'COPYRIGHT', 'usage_mode' => 'link_only',
            'enabled' => 0,
            'attribution_template' => 'Читать в оригинале: {title}. {url}',
            'terms_note' => 'П. 5.3.8 правил запрещает автосбор. Источник выключен.',
        ]),
        $row([
            'code' => 'mendflow_notes', 'name' => 'Конспекты Mendflow',
            'homepage_url' => 'https://mendflow.us/',
            'fetch_kind' => 'manual', 'fetch_url' => 'https://mendflow.us/',
            'schedule' => 'manual', 'license_code' => 'CC-BY-SA-4.0',
            'license_url' => 'https://creativecommons.org/licenses/by-sa/4.0/',
            'usage_mode' => 'verbatim', 'share_alike' => 1,
            'attribution_template' => 'Конспект Mendflow, «{title}». Лицензия CC BY-SA 4.0.',
            'terms_note' => 'Короткий учебный текст команды. Цитаты для ворот берутся из этого конспекта.',
        ]),
        $row([
            'code' => 'cdto_wiki', 'name' => 'cdto.wiki',
            'homepage_url' => 'https://cdto.wiki/',
            'fetch_kind' => 'api', 'fetch_url' => 'https://cdto.wiki/api.php',
            'schedule' => '14d', 'license_code' => 'CC-BY-NC-SA-4.0',
            'license_url' => 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
            'usage_mode' => 'verbatim', 'share_alike' => 1, 'non_commercial' => 1,
            'attribution_template' => 'Источник: cdto.wiki, «{title}». CC BY-NC-SA. Переведено и сокращено.',
        ]),
    ];
}

function growthContentSeedSources(PDO $pdo): int
{
    $sql = 'INSERT INTO pd_sources
        (code, name, homepage_url, fetch_kind, fetch_url, schedule, rate_limit, user_agent,
         license_code, license_url, usage_mode, share_alike, non_commercial, attribution_template,
         terms_checked_at, terms_note, enabled)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON DUPLICATE KEY UPDATE
            name = VALUES(name), homepage_url = VALUES(homepage_url), fetch_kind = VALUES(fetch_kind),
            fetch_url = VALUES(fetch_url), schedule = VALUES(schedule), rate_limit = VALUES(rate_limit),
            user_agent = VALUES(user_agent), license_code = VALUES(license_code), license_url = VALUES(license_url),
            usage_mode = VALUES(usage_mode), share_alike = VALUES(share_alike), non_commercial = VALUES(non_commercial),
            attribution_template = VALUES(attribution_template), terms_checked_at = VALUES(terms_checked_at),
            terms_note = VALUES(terms_note), enabled = VALUES(enabled)';
    $st = $pdo->prepare($sql);
    $n = 0;
    foreach (growthContentSourceRegistry() as $s) {
        $st->execute([
            $s['code'], $s['name'], $s['homepage_url'], $s['fetch_kind'], $s['fetch_url'],
            $s['schedule'], $s['rate_limit'], $s['user_agent'], $s['license_code'], $s['license_url'] ?? null,
            $s['usage_mode'], $s['share_alike'] ? 1 : 0, $s['non_commercial'] ? 1 : 0,
            $s['attribution_template'], $s['terms_checked_at'], $s['terms_note'], $s['enabled'] ? 1 : 0,
        ]);
        $n++;
    }
    return $n;
}
