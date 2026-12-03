-- Sprint 7, Аделя (S7-D1): отметка на мероприятии по QR-коду.
-- Таблицы создаются и автоматически из api/event_checkin_lib.php (mfCheckinEnsureSchema).
CREATE TABLE IF NOT EXISTS event_checkin_keys (
    event_id   INT NOT NULL PRIMARY KEY,
    secret     CHAR(64) NOT NULL,          -- ключ HMAC, наружу не отдаётся
    created_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS event_checkins (
    event_id      INT NOT NULL,
    user_id       INT NOT NULL,
    checked_in_at DATETIME NOT NULL,       -- UTC
    PRIMARY KEY (event_id, user_id),
    KEY idx_event_checkins_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
