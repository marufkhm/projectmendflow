-- S7-R3, Рената: журнал ИИ-проверки постов и комментариев.
-- Таблица создаётся и автоматически из api/ai_moderation_lib.php (aiModEnsureSchema).
-- Текст проверяемых сообщений здесь НЕ хранится: только решение, оценка и маскированные категории.
-- Для отклонённых публикаций target_id = NULL: объект в базе так и не появился.
CREATE TABLE IF NOT EXISTS ai_moderation_checks (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    target_type   VARCHAR(24)  NOT NULL,            -- post | comment | company_comment
    target_id     INT          NULL,
    user_id       INT          NOT NULL,
    status        VARCHAR(16)  NOT NULL,            -- approved | needs_review | rejected | error | skipped
    reason        VARCHAR(32)  NULL,
    detected_by   VARCHAR(16)  NULL,                -- regex | neural | validation | system | none
    toxicity      DECIMAL(5,4) NULL,
    categories    VARCHAR(255) NULL,
    model         VARCHAR(120) NULL,
    latency_ms    INT          NULL,
    review_status VARCHAR(12)  NOT NULL DEFAULT 'none',  -- none | pending | confirmed | dismissed
    reviewed_by   INT          NULL,
    reviewed_at   DATETIME     NULL,
    created_at    DATETIME     NOT NULL,
    KEY idx_aimod_review (review_status, created_at),
    KEY idx_aimod_target (target_type, target_id),
    KEY idx_aimod_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
