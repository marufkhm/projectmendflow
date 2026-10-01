-- ============================================================================
-- 31 — «Развитие», спринт 2: конвейер, кейсы, жалобы, поля источника
-- ----------------------------------------------------------------------------
-- Идемпотентно. api/growth_schema_lib.php применяет файл сам.
-- Вручную: mysql -u mendflow -p mendflow < sql/31_growth_sprint2.sql
--
-- Статус pd_items (probation | live | hidden | retired) на живой базе,
-- где ещё лежат draft/reviewed/live/flagged, меняет growthMigrateItemStatus()
-- в api/growth_schema_lib.php: строки не удаляются,
-- draft → probation, reviewed → live, flagged → hidden, live остаётся live.
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ── Реестр источников: лимиты и примечание к лицензии ───────────────────────
ALTER TABLE pd_sources
    ADD COLUMN IF NOT EXISTS homepage_url VARCHAR(500) DEFAULT NULL AFTER name,
    ADD COLUMN IF NOT EXISTS rate_limit VARCHAR(80) DEFAULT NULL AFTER schedule,
    ADD COLUMN IF NOT EXISTS user_agent VARCHAR(200) DEFAULT NULL AFTER rate_limit,
    ADD COLUMN IF NOT EXISTS terms_note TEXT DEFAULT NULL AFTER terms_checked_at;

-- ── Документы: ETag и хеш для дедупликации. raw_text пуст не в режиме verbatim.
ALTER TABLE pd_source_docs
    ADD COLUMN IF NOT EXISTS url VARCHAR(1000) DEFAULT NULL AFTER source_id,
    ADD COLUMN IF NOT EXISTS lang VARCHAR(12) DEFAULT NULL AFTER author,
    ADD COLUMN IF NOT EXISTS http_status INT DEFAULT NULL AFTER fetched_at,
    ADD COLUMN IF NOT EXISTS etag VARCHAR(200) DEFAULT NULL AFTER http_status,
    ADD COLUMN IF NOT EXISTS last_modified VARCHAR(120) DEFAULT NULL AFTER etag;

ALTER TABLE pd_source_docs
    ADD INDEX IF NOT EXISTS idx_pd_source_docs_hash (content_hash),
    ADD INDEX IF NOT EXISTS idx_pd_source_docs_simhash (simhash);

ALTER TABLE pd_content_candidates
    ADD COLUMN IF NOT EXISTS decided_at DATETIME DEFAULT NULL AFTER created_at;

-- ── Поля источника у заданий и карточек понятий ─────────────────────────────
ALTER TABLE pd_items
    ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1 AFTER status,
    ADD COLUMN IF NOT EXISTS source_doc_id INT DEFAULT NULL AFTER est_minutes,
    ADD COLUMN IF NOT EXISTS candidate_id INT DEFAULT NULL AFTER source_doc_id,
    ADD COLUMN IF NOT EXISTS source_url VARCHAR(1000) DEFAULT NULL AFTER candidate_id,
    ADD COLUMN IF NOT EXISTS license_code VARCHAR(40) DEFAULT NULL AFTER source_url,
    ADD COLUMN IF NOT EXISTS derivation ENUM('original','verbatim','translation','adaptation','summary','link') DEFAULT NULL AFTER license_code,
    ADD COLUMN IF NOT EXISTS attribution_text TEXT DEFAULT NULL AFTER derivation;

ALTER TABLE pd_items
    ADD INDEX IF NOT EXISTS idx_pd_items_source_doc (source_doc_id),
    ADD INDEX IF NOT EXISTS idx_pd_items_candidate (candidate_id);

ALTER TABLE pd_concepts
    ADD COLUMN IF NOT EXISTS status ENUM('probation','live','hidden','retired') NOT NULL DEFAULT 'probation' AFTER typical_mistake,
    ADD COLUMN IF NOT EXISTS source_doc_id INT DEFAULT NULL AFTER status,
    ADD COLUMN IF NOT EXISTS candidate_id INT DEFAULT NULL AFTER source_doc_id,
    ADD COLUMN IF NOT EXISTS source_url VARCHAR(1000) DEFAULT NULL AFTER candidate_id,
    ADD COLUMN IF NOT EXISTS license_code VARCHAR(40) DEFAULT NULL AFTER source_url,
    ADD COLUMN IF NOT EXISTS derivation ENUM('original','verbatim','translation','adaptation','summary','link') DEFAULT NULL AFTER license_code,
    ADD COLUMN IF NOT EXISTS attribution_text TEXT DEFAULT NULL AFTER derivation;

ALTER TABLE pd_concepts
    ADD INDEX IF NOT EXISTS idx_pd_concepts_status (status),
    ADD INDEX IF NOT EXISTS idx_pd_concepts_source_doc (source_doc_id);

-- ── Кейсы (source_url и «что пошло не так» обязательны) ─────────────────────
CREATE TABLE IF NOT EXISTS pd_cases (
    id                    INT AUTO_INCREMENT PRIMARY KEY,
    topic_id              INT           NOT NULL,
    context               TEXT          NOT NULL,
    problem               TEXT          NOT NULL,
    method                TEXT          NOT NULL,
    result                TEXT          NOT NULL,
    what_went_wrong       TEXT          NOT NULL,
    source_url            VARCHAR(1000) NOT NULL,
    source_checked_at     DATETIME      DEFAULT NULL,
    source_hash_at_import CHAR(64)      DEFAULT NULL,
    status                ENUM('probation','live','hidden','retired','broken_link','source_changed') NOT NULL DEFAULT 'probation',
    source_doc_id         INT           DEFAULT NULL,
    candidate_id          INT           DEFAULT NULL,
    license_code          VARCHAR(40)   DEFAULT NULL,
    derivation            ENUM('original','verbatim','translation','adaptation','summary','link') NOT NULL DEFAULT 'summary',
    attribution_text      TEXT          DEFAULT NULL,
    created_at            TIMESTAMP     DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_cases_topic (topic_id, status),
    KEY idx_pd_cases_doc (source_doc_id),
    CONSTRAINT fk_pd_cases_topic FOREIGN KEY (topic_id) REFERENCES pd_topics(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_cases_doc FOREIGN KEY (source_doc_id) REFERENCES pd_source_docs(id) ON DELETE SET NULL,
    CONSTRAINT fk_pd_cases_candidate FOREIGN KEY (candidate_id) REFERENCES pd_content_candidates(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── Жалобы ученика и флаги преподавателя ────────────────────────────────────
CREATE TABLE IF NOT EXISTS pd_item_reports (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    user_id       INT         NOT NULL,
    entity        VARCHAR(40) NOT NULL,
    entity_id     INT         NOT NULL,
    reporter_role ENUM('learner','teacher') NOT NULL DEFAULT 'learner',
    kind          ENUM('report','flag','appeal') NOT NULL DEFAULT 'report',
    reason        ENUM('wrong_key','unclear','fact_error','broken_link','offensive','disagree_grade','other') NOT NULL,
    comment       TEXT        DEFAULT NULL,
    status        ENUM('open','rechecking','confirmed','rejected') NOT NULL DEFAULT 'open',
    created_at    TIMESTAMP   DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_reports_entity (entity, entity_id, status),
    KEY idx_pd_reports_user (user_id, created_at),
    CONSTRAINT fk_pd_reports_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Ночная статистика заданий (заполняется позже; таблица нужна схеме качества).
CREATE TABLE IF NOT EXISTS pd_item_stats (
    item_id           INT  NOT NULL PRIMARY KEY,
    n_answers         INT  NOT NULL DEFAULT 0,
    p_correct         DOUBLE DEFAULT NULL,
    discrimination    DOUBLE DEFAULT NULL,
    distractor_share  JSON DEFAULT NULL,
    median_seconds    INT  DEFAULT NULL,
    n_reports         INT  NOT NULL DEFAULT 0,
    updated_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_pd_item_stats_item FOREIGN KEY (item_id) REFERENCES pd_items(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET FOREIGN_KEY_CHECKS = 1;
