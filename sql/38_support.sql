-- Помощник поддержки: обращения пользователей для панели модерации.
-- Таблицы также создаются автоматически при первом запросе к api/support.php.
CREATE TABLE IF NOT EXISTS support_tickets (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    topic VARCHAR(32) NOT NULL DEFAULT 'other',
    priority ENUM('normal','high','urgent') NOT NULL DEFAULT 'normal',
    status ENUM('new','reviewed','resolved') NOT NULL DEFAULT 'new',
    subject VARCHAR(120) NOT NULL,
    user_unread TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    KEY idx_support_status (status, priority, created_at),
    KEY idx_support_user (user_id, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS support_messages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    ticket_id INT NOT NULL,
    sender ENUM('user','moderator') NOT NULL,
    author_id INT NOT NULL,
    body TEXT NOT NULL,
    created_at DATETIME NOT NULL,
    KEY idx_support_msg_ticket (ticket_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Журнал вызовов модели для поддержки: без текста вопросов.
CREATE TABLE IF NOT EXISTS support_llm_calls (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    model VARCHAR(64) NOT NULL,
    http_status SMALLINT NOT NULL DEFAULT 0,
    error VARCHAR(40) NULL,
    tokens_in INT NOT NULL DEFAULT 0,
    tokens_out INT NOT NULL DEFAULT 0,
    latency_ms INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL,
    KEY idx_support_llm_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
