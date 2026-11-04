-- ============================================================================
-- 36 — «Развитие», спринт 7: причины в очереди работ
-- ----------------------------------------------------------------------------
-- Идемпотентно. api/growth_schema_lib.php применяет файл сам.
-- Таблицы кабинета преподавателя удаляет sql/40_growth_autopilot.sql.
-- ============================================================================

SET NAMES utf8mb4;

ALTER TABLE pd_review_queue ADD COLUMN IF NOT EXISTS kind ENUM('low_agreement','appeal','open') NOT NULL DEFAULT 'open';
ALTER TABLE pd_review_queue ADD COLUMN IF NOT EXISTS reason VARCHAR(80) DEFAULT NULL;
