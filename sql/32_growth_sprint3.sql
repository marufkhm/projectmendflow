-- ============================================================================
-- 32 — «Развитие», спринт 3: активность, план, путь по теме
-- ----------------------------------------------------------------------------
-- Идемпотентно. api/growth_schema_lib.php применяет файл сам.
-- Вручную: mysql -u mendflow -p mendflow < sql/32_growth_sprint3.sql
--
-- Индекс повторений на сегодня уже есть: pd_review_cards.idx_pd_cards_due
-- (user_id, due_at). Уровни пользователя: pk (user_id, skill_id) и
-- idx_pd_mastery_user_status. Ниже — тот же запрос по p, без скана роли.
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS pd_level_claims (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    user_id    INT  NOT NULL,
    skill_id   INT  NOT NULL,
    claim      ENUM('know','dont_know') NOT NULL,
    outcome    ENUM('pending','confirmed','rejected') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_claims_user (user_id, created_at),
    KEY idx_pd_claims_skill (skill_id, outcome),
    CONSTRAINT fk_pd_claims_skill FOREIGN KEY (skill_id) REFERENCES pd_skills(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_claims_user  FOREIGN KEY (user_id)  REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_topic_progress (
    user_id      INT NOT NULL,
    topic_id     INT NOT NULL,
    entry_mode   ENUM('novice','base') NOT NULL DEFAULT 'novice',
    probe_score  DOUBLE DEFAULT NULL,
    step         ENUM('entry','lesson','test','cases','sim','done') NOT NULL DEFAULT 'entry',
    test_fails   TINYINT NOT NULL DEFAULT 0,
    status       ENUM('active','stuck','postponed','mastered') NOT NULL DEFAULT 'active',
    resume_at    DATETIME DEFAULT NULL,
    updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, topic_id),
    KEY idx_pd_progress_topic (topic_id, status),
    KEY idx_pd_progress_resume (user_id, resume_at),
    CONSTRAINT fk_pd_progress_topic FOREIGN KEY (topic_id) REFERENCES pd_topics(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_progress_user  FOREIGN KEY (user_id)  REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_topic_tests (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    user_id         INT     NOT NULL,
    topic_id        INT     NOT NULL,
    n_try           TINYINT NOT NULL DEFAULT 1,
    score           DOUBLE  DEFAULT NULL,
    threshold_used  DOUBLE  NOT NULL DEFAULT 0.8,
    passed          TINYINT(1) DEFAULT NULL,
    feedback_mode   ENUM('immediate','end') NOT NULL DEFAULT 'immediate',
    next_action     ENUM('cases','relesson','prereq','human','postpone') DEFAULT NULL,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_topic_tests_user (user_id, topic_id, created_at),
    CONSTRAINT fk_pd_topic_tests_topic FOREIGN KEY (topic_id) REFERENCES pd_topics(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_topic_tests_user  FOREIGN KEY (user_id)  REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_plans (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    user_id         INT  NOT NULL,
    goal_id         INT  DEFAULT NULL,
    week_start      DATE NOT NULL,
    minutes_budget  INT  NOT NULL DEFAULT 180,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pd_plans_week (user_id, week_start),
    KEY idx_pd_plans_goal (goal_id),
    CONSTRAINT fk_pd_plans_goal FOREIGN KEY (goal_id) REFERENCES pd_user_goals(id) ON DELETE SET NULL,
    CONSTRAINT fk_pd_plans_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_plan_steps (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    plan_id      INT     NOT NULL,
    item_id      INT     DEFAULT NULL,
    topic_id     INT     DEFAULT NULL,
    concept_id   INT     DEFAULT NULL,
    kind         ENUM('new','review','soft','lesson','test','case','sim','project') NOT NULL DEFAULT 'new',
    title        VARCHAR(200) DEFAULT NULL,
    est_minutes  SMALLINT NOT NULL DEFAULT 25,
    status       ENUM('todo','done','skipped') NOT NULL DEFAULT 'todo',
    task_id      INT     DEFAULT NULL,
    ord          SMALLINT NOT NULL DEFAULT 0,
    KEY idx_pd_plan_steps_plan (plan_id, ord),
    KEY idx_pd_plan_steps_item (item_id),
    CONSTRAINT fk_pd_plan_steps_plan    FOREIGN KEY (plan_id)    REFERENCES pd_plans(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_plan_steps_item    FOREIGN KEY (item_id)    REFERENCES pd_items(id) ON DELETE SET NULL,
    CONSTRAINT fk_pd_plan_steps_topic   FOREIGN KEY (topic_id)   REFERENCES pd_topics(id) ON DELETE SET NULL,
    CONSTRAINT fk_pd_plan_steps_concept FOREIGN KEY (concept_id) REFERENCES pd_concepts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_reflections (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    user_id    INT  NOT NULL,
    plan_id    INT  DEFAULT NULL,
    kind       ENUM('session','week') NOT NULL DEFAULT 'session',
    answer     TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_reflections_user (user_id, created_at),
    CONSTRAINT fk_pd_reflections_plan FOREIGN KEY (plan_id) REFERENCES pd_plans(id) ON DELETE SET NULL,
    CONSTRAINT fk_pd_reflections_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Очередь работ с неуверенной оценкой. university_id без FK: таблица вуза
-- может появиться позже, кабинет преподавателя — спринт 7.
CREATE TABLE IF NOT EXISTS pd_review_queue (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    attempt_id     INT NOT NULL,
    reviewer_id    INT DEFAULT NULL,
    university_id  INT DEFAULT NULL,
    status         ENUM('open','done') NOT NULL DEFAULT 'open',
    human_levels   JSON DEFAULT NULL,
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pd_review_queue_attempt (attempt_id),
    KEY idx_pd_review_queue_status (status, created_at),
    CONSTRAINT fk_pd_review_queue_attempt  FOREIGN KEY (attempt_id)  REFERENCES pd_attempts(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_review_queue_reviewer FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_worked_examples (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    concept_id    INT NOT NULL,
    kind          ENUM('worked','pf_task','contrasting') NOT NULL DEFAULT 'worked',
    steps         JSON NOT NULL,
    typical_solutions JSON DEFAULT NULL,
    source_doc_id INT DEFAULT NULL,
    candidate_id  INT DEFAULT NULL,
    license_code  VARCHAR(40) DEFAULT NULL,
    derivation    ENUM('original','verbatim','translation','adaptation','summary','link') DEFAULT NULL,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_examples_concept (concept_id, kind),
    CONSTRAINT fk_pd_examples_concept FOREIGN KEY (concept_id) REFERENCES pd_concepts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE pd_mastery
    ADD INDEX IF NOT EXISTS idx_pd_mastery_user_level (user_id, p);

ALTER TABLE pd_review_cards
    ADD INDEX IF NOT EXISTS idx_pd_cards_due_today (user_id, due_at, confident_error);

SET FOREIGN_KEY_CHECKS = 1;
