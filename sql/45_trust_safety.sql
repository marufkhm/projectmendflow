-- Sprint 7, Абылай: Trust & Safety — фейковые аккаунты и боты.
-- Таблицы создаются и автоматически из api/trust_lib.php (mfTrustEnsureSchema).
-- Полный IP не хранится: только подсеть /24 (IPv4) или /48 (IPv6).

-- Как прошла регистрация: подсеть, браузер, время заполнения формы.
CREATE TABLE IF NOT EXISTS trust_signups (
    user_id    INT NOT NULL PRIMARY KEY,
    ip_prefix  VARCHAR(48) NOT NULL,
    user_agent VARCHAR(255) NULL,
    fill_ms    INT NULL,
    created_at DATETIME NOT NULL,
    KEY idx_trust_signups_prefix (ip_prefix, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Срабатывания защиты: остановленные регистрации (user_id NULL) и заблокированные действия.
CREATE TABLE IF NOT EXISTS trust_events (
    id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id    INT NULL,
    kind       VARCHAR(32) NOT NULL,
    ip_prefix  VARCHAR(48) NULL,
    detail     VARCHAR(255) NULL,
    created_at DATETIME NOT NULL,
    KEY idx_trust_events_kind (kind, created_at),
    KEY idx_trust_events_user (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Решение модератора по аккаунту из очереди «Фейки и боты».
CREATE TABLE IF NOT EXISTS trust_reviews (
    user_id     INT NOT NULL PRIMARY KEY,
    verdict     ENUM('legit','fake') NOT NULL,
    admin_id    INT NOT NULL,
    note        VARCHAR(255) NULL,
    reviewed_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
