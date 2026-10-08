-- ============================================================================
-- 30 — «Развитие» (personal development assistant), спринт 1: ядро pd_*
-- ----------------------------------------------------------------------------
-- Библиотека: pd_roles, pd_skills, pd_skill_edges, pd_blocks, pd_topics,
--             pd_concepts, pd_rubrics, pd_items, pd_rubric_anchors, pd_materials
-- Ученик:     pd_user_goals, pd_mastery, pd_attempts, pd_review_cards
--
-- Кейсы, жалобы и поля источника — sql/31_growth_sprint2.sql (спринт 2).
-- Планы, мини-тесты и путь по теме — sql/32_growth_sprint3.sql.
--
-- Идемпотентно (CREATE TABLE IF NOT EXISTS). api/growth.php применяет этот
-- файл сам при первом запросе (api/growth_schema_lib.php), вручную:
--   mysql -u mendflow -p mendflow < sql/30_growth.sql
--
-- Шкала Эло — логиты: P(успех) = 1 / (1 + exp(-(theta - difficulty_elo))).
-- Ребро prereq: from_skill_id — предпосылка для to_skill_id.
-- Понятие темы — узел pd_skills с parent_id = навык темы; по нему pd_mastery.
--
-- Внутри файла: строка, заканчивающаяся на «;», завершает оператор
-- (так файл режет api/growth_schema_lib.php).
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ── Библиотека ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS pd_roles (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    code        VARCHAR(40)  NOT NULL,
    name_ru     VARCHAR(200) NOT NULL,
    description TEXT         DEFAULT NULL,
    is_active   TINYINT(1)   NOT NULL DEFAULT 1,
    created_at  TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pd_roles_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_skills (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    role_id     INT          DEFAULT NULL,
    parent_id   INT          DEFAULT NULL,
    code        VARCHAR(120) NOT NULL,
    layer       ENUM('pro','soft','meta') NOT NULL DEFAULT 'pro',
    importance  DOUBLE       NOT NULL DEFAULT 0.5,
    esco_uri    VARCHAR(255) DEFAULT NULL,
    onet_code   VARCHAR(20)  DEFAULT NULL,
    name_ru     VARCHAR(200) NOT NULL,
    description TEXT         DEFAULT NULL,
    created_at  TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pd_skills_code (code),
    KEY idx_pd_skills_role (role_id, layer),
    KEY idx_pd_skills_parent (parent_id),
    CONSTRAINT fk_pd_skills_role   FOREIGN KEY (role_id)   REFERENCES pd_roles(id)  ON DELETE SET NULL,
    CONSTRAINT fk_pd_skills_parent FOREIGN KEY (parent_id) REFERENCES pd_skills(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_skill_edges (
    from_skill_id INT NOT NULL,
    to_skill_id   INT NOT NULL,
    kind          ENUM('prereq','similar') NOT NULL DEFAULT 'prereq',
    weight        DOUBLE NOT NULL DEFAULT 1,
    PRIMARY KEY (from_skill_id, to_skill_id, kind),
    KEY idx_pd_edges_to (to_skill_id, kind),
    CONSTRAINT fk_pd_edges_from FOREIGN KEY (from_skill_id) REFERENCES pd_skills(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_edges_to   FOREIGN KEY (to_skill_id)   REFERENCES pd_skills(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_blocks (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    role_id     INT          NOT NULL,
    code        VARCHAR(120) NOT NULL,
    ord         TINYINT      NOT NULL DEFAULT 0,
    title_ru    VARCHAR(200) NOT NULL,
    description TEXT         DEFAULT NULL,
    UNIQUE KEY uq_pd_blocks_code (code),
    KEY idx_pd_blocks_role (role_id, ord),
    CONSTRAINT fk_pd_blocks_role FOREIGN KEY (role_id) REFERENCES pd_roles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_topics (
    id                    INT AUTO_INCREMENT PRIMARY KEY,
    block_id              INT     NOT NULL,
    skill_id              INT     NOT NULL,
    ord                   TINYINT NOT NULL DEFAULT 0,
    element_interactivity ENUM('low','high') NOT NULL DEFAULT 'low',
    pf_allowed            TINYINT(1) NOT NULL DEFAULT 1,
    test_threshold        DOUBLE  NOT NULL DEFAULT 0.8,
    test_min_items        TINYINT NOT NULL DEFAULT 6,
    max_test_tries        TINYINT NOT NULL DEFAULT 3,
    UNIQUE KEY uq_pd_topics_skill (skill_id),
    KEY idx_pd_topics_block (block_id, ord),
    CONSTRAINT fk_pd_topics_block FOREIGN KEY (block_id) REFERENCES pd_blocks(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_topics_skill FOREIGN KEY (skill_id) REFERENCES pd_skills(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_concepts (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    topic_id        INT     NOT NULL,
    skill_id        INT     NOT NULL,
    ord             TINYINT NOT NULL DEFAULT 0,
    problem         TEXT    DEFAULT NULL,
    concept         TEXT    DEFAULT NULL,
    example         TEXT    DEFAULT NULL,
    typical_mistake TEXT    DEFAULT NULL,
    UNIQUE KEY uq_pd_concepts_skill (skill_id),
    KEY idx_pd_concepts_topic (topic_id, ord),
    CONSTRAINT fk_pd_concepts_topic FOREIGN KEY (topic_id) REFERENCES pd_topics(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_concepts_skill FOREIGN KEY (skill_id) REFERENCES pd_skills(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_rubrics (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    code       VARCHAR(120) DEFAULT NULL,
    title      VARCHAR(200) NOT NULL,
    criteria   JSON         NOT NULL,
    created_at TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pd_rubrics_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- origin: manual — внесено человеком, llm — сгенерировано и прошло автопроверки.
-- status: probation (испытательный срок, вес 0.5) | live | hidden | retired.
-- Старые значения draft/reviewed/flagged переносятся без удаления строк
-- в growthMigrateItemStatus() (sql/31_growth_sprint2.sql).
-- case_id → pd_cases: внешний ключ добавляет sql/31_growth_sprint2.sql.
CREATE TABLE IF NOT EXISTS pd_items (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    skill_id       INT     NOT NULL,
    concept_id     INT     DEFAULT NULL,
    case_id        INT     DEFAULT NULL,
    variant_of     INT     DEFAULT NULL,
    rubric_id      INT     DEFAULT NULL,
    type           ENUM('quiz','explain','task','dialog','dilemma','question_storm',
                        'recall','find_error','which_method','first_step','case_question','project') NOT NULL DEFAULT 'quiz',
    prompt         TEXT    NOT NULL,
    payload        JSON    DEFAULT NULL,
    difficulty_elo DOUBLE  NOT NULL DEFAULT 0,
    n_answers      INT     NOT NULL DEFAULT 0,
    bloom_level    TINYINT NOT NULL DEFAULT 1,
    status         ENUM('probation','live','hidden','retired') NOT NULL DEFAULT 'probation',
    origin         ENUM('manual','llm') NOT NULL DEFAULT 'manual',
    est_minutes    TINYINT NOT NULL DEFAULT 2,
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_pd_items_skill (skill_id, status, type),
    KEY idx_pd_items_concept (concept_id),
    KEY idx_pd_items_case (case_id),
    KEY idx_pd_items_variant (variant_of),
    KEY idx_pd_items_status (status, type),
    CONSTRAINT fk_pd_items_skill   FOREIGN KEY (skill_id)   REFERENCES pd_skills(id)   ON DELETE CASCADE,
    CONSTRAINT fk_pd_items_concept FOREIGN KEY (concept_id) REFERENCES pd_concepts(id) ON DELETE SET NULL,
    CONSTRAINT fk_pd_items_variant FOREIGN KEY (variant_of) REFERENCES pd_items(id)    ON DELETE SET NULL,
    CONSTRAINT fk_pd_items_rubric  FOREIGN KEY (rubric_id)  REFERENCES pd_rubrics(id)  ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- license / attribution: материалы под NC-лицензиями только с указанием авторства.
CREATE TABLE IF NOT EXISTS pd_materials (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    skill_id    INT           NOT NULL,
    lesson_id   INT           DEFAULT NULL,
    url         VARCHAR(1000) DEFAULT NULL,
    title       VARCHAR(255)  NOT NULL,
    summary     TEXT          DEFAULT NULL,
    license     VARCHAR(60)   DEFAULT NULL,
    attribution VARCHAR(500)  DEFAULT NULL,
    created_at  TIMESTAMP     DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_materials_skill (skill_id),
    KEY idx_pd_materials_lesson (lesson_id),
    CONSTRAINT fk_pd_materials_skill FOREIGN KEY (skill_id) REFERENCES pd_skills(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── Модель ученика ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS pd_user_goals (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    user_id        INT    NOT NULL,
    role_id        INT    NOT NULL,
    hours_per_week DOUBLE NOT NULL DEFAULT 3,
    status         ENUM('active','archived') NOT NULL DEFAULT 'active',
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_pd_goals_user (user_id, status),
    CONSTRAINT fk_pd_goals_role FOREIGN KEY (role_id) REFERENCES pd_roles(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_goals_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- badge_id → user_badges.id (таблица создаётся лениво в badges_lib.php, без FK).
CREATE TABLE IF NOT EXISTS pd_mastery (
    user_id         INT    NOT NULL,
    skill_id        INT    NOT NULL,
    theta           DOUBLE NOT NULL DEFAULT 0,
    p               DOUBLE NOT NULL DEFAULT 0.3,
    fsrs_stability  DOUBLE DEFAULT NULL,
    fsrs_difficulty DOUBLE DEFAULT NULL,
    last_seen       DATETIME DEFAULT NULL,
    n_attempts      INT    NOT NULL DEFAULT 0,
    status          ENUM('later','available','mastered') NOT NULL DEFAULT 'available',
    badge_id        INT    DEFAULT NULL,
    updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, skill_id),
    KEY idx_pd_mastery_skill (skill_id),
    KEY idx_pd_mastery_user_status (user_id, status),
    CONSTRAINT fk_pd_mastery_skill FOREIGN KEY (skill_id) REFERENCES pd_skills(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_mastery_user  FOREIGN KEY (user_id)  REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── Активность ──────────────────────────────────────────────────────────────
-- plan_step_id / topic_test_id: таблицы планов и мини-тестов — спринт 2.
CREATE TABLE IF NOT EXISTS pd_attempts (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    user_id       INT     NOT NULL,
    item_id       INT     NOT NULL,
    plan_step_id  INT     DEFAULT NULL,
    topic_test_id INT     DEFAULT NULL,
    phase         ENUM('probe','pf','lesson','test','review','case','project') NOT NULL DEFAULT 'test',
    hint_level    TINYINT NOT NULL DEFAULT 0,
    answer        TEXT    DEFAULT NULL,
    confidence    TINYINT DEFAULT NULL,
    score         DOUBLE  DEFAULT NULL,
    grade_source  ENUM('auto','llm','peer','teacher') NOT NULL DEFAULT 'auto',
    agreement     DOUBLE  DEFAULT NULL,
    weight        DOUBLE  NOT NULL DEFAULT 1,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_attempts_user (user_id, created_at),
    KEY idx_pd_attempts_item (item_id),
    KEY idx_pd_attempts_plan_step (plan_step_id),
    KEY idx_pd_attempts_topic_test (topic_test_id),
    CONSTRAINT fk_pd_attempts_item FOREIGN KEY (item_id) REFERENCES pd_items(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_attempts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_rubric_anchors (
    id                INT AUTO_INCREMENT PRIMARY KEY,
    rubric_id         INT         NOT NULL,
    criterion         VARCHAR(80) NOT NULL,
    level             TINYINT     NOT NULL,
    answer_text       TEXT        NOT NULL,
    source_attempt_id INT         DEFAULT NULL,
    created_at        TIMESTAMP   DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_anchors_rubric (rubric_id, criterion, level),
    CONSTRAINT fk_pd_anchors_rubric  FOREIGN KEY (rubric_id)         REFERENCES pd_rubrics(id)  ON DELETE CASCADE,
    CONSTRAINT fk_pd_anchors_attempt FOREIGN KEY (source_attempt_id) REFERENCES pd_attempts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Ошибки: шаги 0–3 = интервалы 1 / 7 / 30 дней, дальше FSRS (п. 5.0.6).
CREATE TABLE IF NOT EXISTS pd_review_cards (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    user_id         INT        NOT NULL,
    item_id         INT        NOT NULL,
    concept_id      INT        DEFAULT NULL,
    source          ENUM('error','regular') NOT NULL DEFAULT 'regular',
    confident_error TINYINT(1) NOT NULL DEFAULT 0,
    step            TINYINT    NOT NULL DEFAULT 0,
    due_at          DATETIME   NOT NULL,
    fsrs_stability  DOUBLE     DEFAULT NULL,
    fsrs_difficulty DOUBLE     DEFAULT NULL,
    last_review_at  DATETIME   DEFAULT NULL,
    created_at      TIMESTAMP  DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pd_cards_user_item (user_id, item_id),
    KEY idx_pd_cards_due (user_id, due_at),
    KEY idx_pd_cards_concept (concept_id),
    CONSTRAINT fk_pd_cards_item    FOREIGN KEY (item_id)    REFERENCES pd_items(id)    ON DELETE CASCADE,
    CONSTRAINT fk_pd_cards_concept FOREIGN KEY (concept_id) REFERENCES pd_concepts(id) ON DELETE SET NULL,
    CONSTRAINT fk_pd_cards_user    FOREIGN KEY (user_id)    REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── Конвейер контента (п. 5.12) ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS pd_sources (
    id                   INT AUTO_INCREMENT PRIMARY KEY,
    code                 VARCHAR(80)  NOT NULL,
    name                 VARCHAR(200) NOT NULL,
    fetch_kind           ENUM('git','api','rss','manual') NOT NULL DEFAULT 'manual',
    fetch_url            VARCHAR(1000) DEFAULT NULL,
    schedule             VARCHAR(40)   DEFAULT NULL,
    license_code         VARCHAR(40)   DEFAULT NULL,
    license_url          VARCHAR(500)  DEFAULT NULL,
    usage_mode           ENUM('verbatim','summary_link','link_only') NOT NULL DEFAULT 'summary_link',
    share_alike          TINYINT(1) NOT NULL DEFAULT 0,
    non_commercial       TINYINT(1) NOT NULL DEFAULT 0,
    attribution_template TEXT          DEFAULT NULL,
    terms_checked_at     DATETIME      DEFAULT NULL,
    enabled              TINYINT(1) NOT NULL DEFAULT 1,
    created_at           TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pd_sources_code (code),
    KEY idx_pd_sources_enabled (enabled, fetch_kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_source_docs (
    id                    INT AUTO_INCREMENT PRIMARY KEY,
    source_id             INT           NOT NULL,
    canonical_url         VARCHAR(1000) NOT NULL,
    title                 VARCHAR(500)  DEFAULT NULL,
    author                VARCHAR(200)  DEFAULT NULL,
    published_at          DATETIME      DEFAULT NULL,
    fetched_at            DATETIME      DEFAULT NULL,
    content_hash          CHAR(64)      DEFAULT NULL,
    simhash               BIGINT        DEFAULT NULL,
    raw_text              MEDIUMTEXT    DEFAULT NULL,
    license_code_override VARCHAR(40)   DEFAULT NULL,
    UNIQUE KEY uq_pd_source_docs_url (canonical_url(500)),
    KEY idx_pd_source_docs_source (source_id, fetched_at),
    CONSTRAINT fk_pd_source_docs_source FOREIGN KEY (source_id) REFERENCES pd_sources(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_content_candidates (
    id                INT AUTO_INCREMENT PRIMARY KEY,
    source_doc_id     INT          DEFAULT NULL,
    topic_id          INT          NOT NULL,
    target            ENUM('concept','case','item','rubric','material','sim','dialog') NOT NULL,
    payload           JSON         NOT NULL,
    evidence          JSON         DEFAULT NULL,
    llm_provider      VARCHAR(40)  DEFAULT NULL,
    llm_model         VARCHAR(80)  DEFAULT NULL,
    prompt_version    VARCHAR(40)  DEFAULT NULL,
    quality_score     DOUBLE       DEFAULT NULL,
    status            ENUM('new','checking','passed','rejected','duplicate','published') NOT NULL DEFAULT 'new',
    published_entity  VARCHAR(40)  DEFAULT NULL,
    published_id      INT          DEFAULT NULL,
    created_at        TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_candidates_status (status, created_at),
    KEY idx_pd_candidates_topic (topic_id, target),
    CONSTRAINT fk_pd_candidates_topic FOREIGN KEY (topic_id) REFERENCES pd_topics(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_candidates_doc FOREIGN KEY (source_doc_id) REFERENCES pd_source_docs(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_quality_checks (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    candidate_id   INT          DEFAULT NULL,
    entity         VARCHAR(40)  DEFAULT NULL,
    entity_id      INT          DEFAULT NULL,
    gate           VARCHAR(20)  NOT NULL,
    checker_model  VARCHAR(80)  DEFAULT NULL,
    scores         JSON         DEFAULT NULL,
    passed         TINYINT(1)   NOT NULL DEFAULT 0,
    reason         TEXT         DEFAULT NULL,
    created_at     TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_quality_candidate (candidate_id, gate),
    KEY idx_pd_quality_entity (entity, entity_id),
    CONSTRAINT fk_pd_quality_candidate FOREIGN KEY (candidate_id) REFERENCES pd_content_candidates(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_library_log (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    actor_id      INT          DEFAULT NULL,
    entity        VARCHAR(40)  NOT NULL,
    entity_id     INT          NOT NULL,
    action        ENUM('create','update','delete','flag','retire') NOT NULL,
    candidate_id  INT          DEFAULT NULL,
    source_doc_id INT          DEFAULT NULL,
    diff          JSON         DEFAULT NULL,
    created_at    TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_library_entity (entity, entity_id, created_at),
    KEY idx_pd_library_actor (actor_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── Учёт бесплатного ИИ (п. 5.11) ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS pd_llm_calls (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id       INT          DEFAULT NULL,
    provider      VARCHAR(40)  NOT NULL,
    model         VARCHAR(80)  NOT NULL,
    purpose       VARCHAR(40)  NOT NULL DEFAULT 'chat',
    tokens_in     INT          NOT NULL DEFAULT 0,
    tokens_out    INT          NOT NULL DEFAULT 0,
    tokens_cached INT          NOT NULL DEFAULT 0,
    http_status   INT          NOT NULL DEFAULT 200,
    from_cache    TINYINT(1)   NOT NULL DEFAULT 0,
    latency_ms    INT          DEFAULT NULL,
    created_at    TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_llm_calls_user_day (user_id, created_at),
    KEY idx_pd_llm_calls_provider_day (provider, model, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_llm_quota (
    provider            VARCHAR(40) NOT NULL,
    model               VARCHAR(80) NOT NULL,
    day                 DATE        NOT NULL,
    rpd_limit           INT         DEFAULT NULL,
    tpd_limit           INT         DEFAULT NULL,
    requests_used       INT         NOT NULL DEFAULT 0,
    tokens_used         INT         NOT NULL DEFAULT 0,
    learner_reserve_pct TINYINT     NOT NULL DEFAULT 70,
    blocked_until       DATETIME    DEFAULT NULL,
    PRIMARY KEY (provider, model, day)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_llm_cache (
    cache_key   CHAR(64)     NOT NULL,
    purpose     VARCHAR(40)  NOT NULL,
    item_id     INT          DEFAULT NULL,
    response    MEDIUMTEXT   NOT NULL,
    hits        INT          NOT NULL DEFAULT 0,
    expires_at  DATETIME     NOT NULL,
    created_at  TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (cache_key),
    KEY idx_pd_llm_cache_expires (expires_at),
    KEY idx_pd_llm_cache_item (item_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET FOREIGN_KEY_CHECKS = 1;
