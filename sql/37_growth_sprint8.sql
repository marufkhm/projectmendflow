-- ============================================================================
-- 37 — «Развитие», спринт 8: приватность портфолио и пилот
-- ----------------------------------------------------------------------------
-- Идемпотентно. api/growth_schema_lib.php применяет файл сам.
-- Вручную: mysql -u mendflow -p mendflow < sql/37_growth_sprint8.sql
-- Откат (стенд): sql/37_growth_sprint8_rollback.sql.example
--
-- portfolio_ok — можно публиковать итоги блока в портфолио / ленту.
-- ai_ok по-прежнему = согласие на трансграничную передачу зарубежному ИИ.
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

ALTER TABLE pd_consents
    ADD COLUMN IF NOT EXISTS portfolio_ok TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS portfolio_at DATETIME DEFAULT NULL;

CREATE TABLE IF NOT EXISTS pd_pilot_settings (
    id            TINYINT NOT NULL PRIMARY KEY DEFAULT 1,
    enabled       TINYINT(1) NOT NULL DEFAULT 0,
    group_id      INT DEFAULT NULL,
    pilot_date    DATE DEFAULT NULL,
    note          VARCHAR(500) DEFAULT NULL,
    updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO pd_pilot_settings (id, enabled, note)
VALUES (1, 0, 'Пилот выключен, пока не согласованы группа и дата')
ON DUPLICATE KEY UPDATE note = VALUES(note);

SET FOREIGN_KEY_CHECKS = 1;
