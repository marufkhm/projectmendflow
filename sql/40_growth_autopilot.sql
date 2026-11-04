-- Автопилот «Развития»: журнал решений, которые раньше принимал преподаватель.
-- Каждое решение видно ученику и объясняется текстом.

CREATE TABLE IF NOT EXISTS pd_autopilot_events (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    user_id     INT          DEFAULT NULL,
    kind        VARCHAR(40)  NOT NULL,
    attempt_id  INT          DEFAULT NULL,
    item_id     INT          DEFAULT NULL,
    message     TEXT         NOT NULL,
    detail      JSON         DEFAULT NULL,
    created_at  TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_autopilot_user (user_id, id),
    KEY idx_pd_autopilot_kind (kind, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Кабинет преподавателя удалён вместе с группами, назначениями и журналом доступа.
-- Оценки преподавателя в pd_attempts и эталоны в pd_rubric_anchors остаются.
SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS pd_group_item_hides;
DROP TABLE IF EXISTS pd_assignments;
DROP TABLE IF EXISTS pd_teacher_access_log;
DROP TABLE IF EXISTS pd_group_members;
DROP TABLE IF EXISTS pd_groups;
SET FOREIGN_KEY_CHECKS = 1;

ALTER TABLE pd_review_queue DROP COLUMN IF EXISTS group_id;
