-- Sprint 6, Аделя: опросы в ленте. Таблицы создаются и автоматически из api/polls_lib.php.
CREATE TABLE IF NOT EXISTS polls (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    post_id    INT NOT NULL,
    user_id    INT NOT NULL,
    created_at DATETIME NOT NULL,
    UNIQUE KEY uq_polls_post (post_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS poll_options (
    id       INT AUTO_INCREMENT PRIMARY KEY,
    poll_id  INT NOT NULL,
    position TINYINT NOT NULL,
    text     VARCHAR(80) NOT NULL,
    KEY idx_poll_options_poll (poll_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS poll_votes (
    poll_id    INT NOT NULL,
    user_id    INT NOT NULL,
    option_id  INT NOT NULL,
    created_at DATETIME NOT NULL,
    PRIMARY KEY (poll_id, user_id),
    KEY idx_poll_votes_option (option_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
