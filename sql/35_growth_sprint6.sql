-- ============================================================================
-- 35 — «Развитие», спринт 6: симулятор, тренажёр, итог блока
-- ----------------------------------------------------------------------------
-- Идемпотентно. api/growth_schema_lib.php применяет файл сам.
-- Вручную: mysql -u mendflow -p mendflow < sql/35_growth_sprint6.sql
--
-- Зерно и state_json делают прохождение воспроизводимым.
-- Разбор лежит отдельно: без строки в pd_sim_debriefs прохождение не засчитано.
-- pd_coach_threads — диалог тренажёра. pd_coach_turns — реплики наставника (спринт 5).
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS pd_sim_scenarios (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    block_code   VARCHAR(120) NOT NULL,
    code         VARCHAR(120) NOT NULL,
    title        VARCHAR(200) NOT NULL,
    state_graph  JSON         NOT NULL,
    param_schema JSON         DEFAULT NULL,
    UNIQUE KEY uq_pd_sim_code (code),
    KEY idx_pd_sim_block (block_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_sim_runs (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    user_id       INT          NOT NULL,
    scenario_code VARCHAR(120) NOT NULL,
    seed          INT          NOT NULL,
    state_json    JSON         NOT NULL,
    llm_calls     TINYINT      NOT NULL DEFAULT 0,
    finished      TINYINT(1)   NOT NULL DEFAULT 0,
    debriefed     TINYINT(1)   NOT NULL DEFAULT 0,
    counted       TINYINT(1)   NOT NULL DEFAULT 0,
    created_at    TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_sim_runs_user (user_id, id),
    CONSTRAINT fk_pd_sim_runs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_sim_debriefs (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    run_id     INT  NOT NULL,
    body       TEXT NOT NULL,
    llm_note   TEXT DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pd_sim_debrief_run (run_id),
    CONSTRAINT fk_pd_sim_debrief_run FOREIGN KEY (run_id) REFERENCES pd_sim_runs(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_coach_threads (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    user_id       INT          NOT NULL,
    scenario_code VARCHAR(120) NOT NULL,
    turns         JSON         NOT NULL,
    best_line     VARCHAR(500) DEFAULT NULL,
    worst_line    VARCHAR(500) DEFAULT NULL,
    score         DOUBLE       DEFAULT NULL,
    finished      TINYINT(1)   NOT NULL DEFAULT 0,
    counted       TINYINT(1)   NOT NULL DEFAULT 0,
    debrief       TEXT         DEFAULT NULL,
    created_at    TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_coach_threads_user (user_id, id),
    CONSTRAINT fk_pd_coach_threads_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_block_finales (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    user_id        INT          NOT NULL,
    block_code     VARCHAR(120) NOT NULL,
    project_text   TEXT         DEFAULT NULL,
    capstone_score DOUBLE       DEFAULT NULL,
    portfolio      TINYINT(1)   NOT NULL DEFAULT 0,
    transfer_ok    TINYINT(1)   NOT NULL DEFAULT 0,
    created_at     TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pd_finale_user_block (user_id, block_code),
    CONSTRAINT fk_pd_finale_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE pd_items ADD COLUMN IF NOT EXISTS replace_attempts TINYINT NOT NULL DEFAULT 0;
ALTER TABLE pd_topic_progress ADD COLUMN IF NOT EXISTS transfer_ok TINYINT(1) NOT NULL DEFAULT 0;

SET FOREIGN_KEY_CHECKS = 1;
