-- Sprint 7, Аделя (S7-D2): голосовые сообщения в чате и их расшифровка.
-- Таблицы создаются и автоматически из api/voice_notes_lib.php (mfVoiceEnsureSchema).
CREATE TABLE IF NOT EXISTS voice_notes (
    id                INT AUTO_INCREMENT PRIMARY KEY,
    message_id        INT NOT NULL,
    from_id           INT NOT NULL,
    to_id             INT NOT NULL,
    file_name         VARCHAR(80) NOT NULL,   -- uploads/voice/<file_name>, отдаётся только через api/voice_notes.php
    mime              VARCHAR(40) NOT NULL,
    size_bytes        INT NOT NULL,
    duration_ms       INT NOT NULL,
    transcript        TEXT NULL,
    transcript_status ENUM('none','done','failed','empty') NOT NULL DEFAULT 'none',
    transcript_model  VARCHAR(80) NULL,
    transcribed_at    DATETIME NULL,
    created_at        DATETIME NOT NULL,
    UNIQUE KEY uq_voice_notes_message (message_id),
    KEY idx_voice_notes_pair (from_id, to_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Журнал вызовов распознавания: без текста и без аудио, только для лимита и обзора расходов.
CREATE TABLE IF NOT EXISTS voice_transcribe_calls (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    user_id     INT NOT NULL,
    model       VARCHAR(80) NOT NULL,
    http_status INT NOT NULL,
    error       VARCHAR(40) NULL,
    latency_ms  INT NOT NULL,
    created_at  DATETIME NOT NULL,
    KEY idx_voice_calls_time (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
