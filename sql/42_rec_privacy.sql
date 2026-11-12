-- Sprint 6, Маруф: настройки рекомендаций друзей.
-- Таблица и колонки создаются и автоматически из PHP (api/rec_settings_lib.php).

ALTER TABLE users ADD COLUMN IF NOT EXISTS rec_activity_opt_out TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE friend_requests ADD COLUMN IF NOT EXISTS source VARCHAR(20) NULL DEFAULT NULL;

CREATE TABLE IF NOT EXISTS friend_rec_dismissals (
    user_id      INT NOT NULL,
    candidate_id INT NOT NULL,
    created_at   DATETIME NOT NULL,
    PRIMARY KEY (user_id, candidate_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
