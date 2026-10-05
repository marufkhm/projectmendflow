-- ============================================================================
-- 34 — «Развитие», спринт 5: реплики наставника
-- ----------------------------------------------------------------------------
-- Идемпотентно. api/growth_schema_lib.php применяет файл сам.
-- Вручную: mysql -u mendflow -p mendflow < sql/34_growth_sprint5.sql
--
-- question хранит уже обезличенный текст: имя, почта и id снимаются до записи.
-- Полнотекст по pd_materials и, если таблица есть, по mf_course_lessons
-- добавляет growthEnsureSprint5Search(), а не этот файл: повторный ALTER
-- и отсутствующая таблица уроков не должны ронять схему.
-- Нулевое хранение Groq включается в кабинете Groq, это не колонка базы.
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS pd_coach_turns (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    user_id     INT  NOT NULL,
    topic_id    INT  DEFAULT NULL,
    question    VARCHAR(2000) NOT NULL,
    answer      TEXT NOT NULL,
    source_urls JSON DEFAULT NULL,
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_coach_user (user_id, id),
    CONSTRAINT fk_pd_coach_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_coach_topic FOREIGN KEY (topic_id) REFERENCES pd_topics(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET FOREIGN_KEY_CHECKS = 1;
