-- ============================================================================
-- 33 — «Развитие», спринт 4: согласие и состав мини-теста
-- ----------------------------------------------------------------------------
-- Идемпотентно. api/growth_schema_lib.php применяет файл сам.
-- Вручную: mysql -u mendflow -p mendflow < sql/33_growth_sprint4.sql
--
-- data_ok — обработка ответов в «Развитии».
-- ai_ok   — отдельное согласие отправлять ответы зарубежному ИИ.
-- Без data_ok ответы не пишутся. Без ai_ok провайдер не вызывается.
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS pd_consents (
    user_id  INT NOT NULL PRIMARY KEY,
    data_ok  TINYINT(1) NOT NULL DEFAULT 0,
    ai_ok    TINYINT(1) NOT NULL DEFAULT 0,
    data_at  DATETIME DEFAULT NULL,
    ai_at    DATETIME DEFAULT NULL,
    CONSTRAINT fk_pd_consents_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE pd_topic_tests
    ADD COLUMN IF NOT EXISTS item_ids JSON NULL;

SET FOREIGN_KEY_CHECKS = 1;
