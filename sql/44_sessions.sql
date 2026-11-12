-- Sprint 6, Абылай: устройства сессий и известные устройства для уведомления о новом входе.
-- Колонки и таблица создаются и автоматически из api/sessions_lib.php.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_agent VARCHAR(255) NULL;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip VARCHAR(45) NULL;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS device VARCHAR(80) NULL;

CREATE TABLE IF NOT EXISTS known_devices (
    user_id     INT NOT NULL,
    device_hash CHAR(64) NOT NULL,
    device      VARCHAR(80) NOT NULL,
    first_seen  DATETIME NOT NULL,
    last_seen   DATETIME NOT NULL,
    PRIMARY KEY (user_id, device_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
