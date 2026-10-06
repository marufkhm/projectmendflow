-- ============================================================================
-- 36 — «Развитие», спринт 7: кабинет преподавателя
-- ----------------------------------------------------------------------------
-- Идемпотентно. api/growth_schema_lib.php применяет файл сам.
-- Вручную: mysql -u mendflow -p mendflow < sql/36_growth_sprint7.sql
--
-- Без consent_visible преподаватель видит только факт участия.
-- Журнал pd_teacher_access_log пишет каждый просмотр карточки.
-- Два флага разных преподавателей снимают задание; один скрывает в группе.
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS pd_groups (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    teacher_id     INT          NOT NULL,
    university_id  INT          DEFAULT NULL,
    title          VARCHAR(200) NOT NULL,
    invite_code    VARCHAR(16)  NOT NULL,
    created_at     TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pd_groups_invite (invite_code),
    KEY idx_pd_groups_teacher (teacher_id),
    CONSTRAINT fk_pd_groups_teacher FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_group_members (
    group_id         INT        NOT NULL,
    user_id          INT        NOT NULL,
    consent_visible  TINYINT(1) NOT NULL DEFAULT 0,
    push_ok          TINYINT(1) NOT NULL DEFAULT 1,
    joined_at        TIMESTAMP  DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (group_id, user_id),
    KEY idx_pd_group_members_user (user_id),
    CONSTRAINT fk_pd_gm_group FOREIGN KEY (group_id) REFERENCES pd_groups(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_gm_user  FOREIGN KEY (user_id)  REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_teacher_access_log (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    teacher_id  INT         NOT NULL,
    student_id  INT         NOT NULL,
    group_id    INT         NOT NULL,
    action      VARCHAR(40) NOT NULL DEFAULT 'view_card',
    created_at  TIMESTAMP   DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_tal_teacher (teacher_id, created_at),
    KEY idx_pd_tal_student (student_id, created_at),
    CONSTRAINT fk_pd_tal_teacher FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_tal_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_tal_group   FOREIGN KEY (group_id)   REFERENCES pd_groups(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_assignments (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    group_id    INT          NOT NULL,
    topic_id    INT          DEFAULT NULL,
    block_code  VARCHAR(120) DEFAULT NULL,
    title       VARCHAR(200) NOT NULL,
    due_at      DATE         DEFAULT NULL,
    created_by  INT          NOT NULL,
    created_at  TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    KEY idx_pd_assign_group (group_id, due_at),
    CONSTRAINT fk_pd_assign_group  FOREIGN KEY (group_id)   REFERENCES pd_groups(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_assign_topic  FOREIGN KEY (topic_id)   REFERENCES pd_topics(id) ON DELETE SET NULL,
    CONSTRAINT fk_pd_assign_author FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pd_group_item_hides (
    group_id   INT NOT NULL,
    item_id    INT NOT NULL,
    teacher_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (group_id, item_id),
    KEY idx_pd_gih_item (item_id),
    CONSTRAINT fk_pd_gih_group   FOREIGN KEY (group_id)   REFERENCES pd_groups(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_gih_item    FOREIGN KEY (item_id)    REFERENCES pd_items(id) ON DELETE CASCADE,
    CONSTRAINT fk_pd_gih_teacher FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE pd_review_queue ADD COLUMN IF NOT EXISTS group_id INT DEFAULT NULL;
ALTER TABLE pd_review_queue ADD COLUMN IF NOT EXISTS kind ENUM('low_agreement','appeal','open') NOT NULL DEFAULT 'open';
ALTER TABLE pd_review_queue ADD COLUMN IF NOT EXISTS reason VARCHAR(80) DEFAULT NULL;

SET FOREIGN_KEY_CHECKS = 1;
