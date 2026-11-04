-- Скрытые сигналы рекомендаций друзей.
-- Таблицы создаются и автоматически из PHP; файл нужен для ручного развёртывания.

CREATE TABLE IF NOT EXISTS profile_views (
    viewer_id      INT NOT NULL,
    viewed_id      INT NOT NULL,
    visit_count    INT NOT NULL DEFAULT 1,
    last_viewed_at DATETIME NOT NULL,
    PRIMARY KEY (viewer_id, viewed_id),
    KEY idx_profile_views_viewed (viewed_id, last_viewed_at),
    KEY idx_profile_views_time (last_viewed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS friend_rec_impressions (
    user_id       INT NOT NULL,
    candidate_id  INT NOT NULL,
    shown_count   INT NOT NULL DEFAULT 1,
    last_shown_at DATETIME NOT NULL,
    PRIMARY KEY (user_id, candidate_id),
    KEY idx_fri_candidate (candidate_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
