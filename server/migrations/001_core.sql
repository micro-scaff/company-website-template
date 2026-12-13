-- 官网模板的站点、会话、内容、媒体和表单存储结构。
CREATE TABLE IF NOT EXISTS admin_users (
    id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
    login_name VARCHAR(80) NOT NULL UNIQUE,
    display_name VARCHAR(120) NOT NULL,
    password_hash VARBINARY(255) NOT NULL,
    role ENUM('admin', 'editor') NOT NULL,
    status ENUM('active', 'disabled') NOT NULL DEFAULT 'active',
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash BINARY(32) PRIMARY KEY,
    user_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    csrf_secret VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    idle_expires_at DATETIME(6) NOT NULL,
    revoked_at DATETIME(6),
    KEY sessions_user (user_id),
    CONSTRAINT session_user FOREIGN KEY (user_id) REFERENCES admin_users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS languages (
    code VARCHAR(35) COLLATE utf8mb4_bin PRIMARY KEY,
    display_name VARCHAR(80) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INT NOT NULL DEFAULT 0,
    direction ENUM('ltr', 'rtl') NOT NULL DEFAULT 'ltr'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS site_runtime (
    id TINYINT PRIMARY KEY,
    default_locale VARCHAR(35) COLLATE utf8mb4_bin,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    CONSTRAINT runtime_language FOREIGN KEY (default_locale) REFERENCES languages (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT IGNORE INTO languages (code,display_name) VALUES ('und','系统共用配置');
INSERT IGNORE INTO site_runtime (id) VALUES (1);

CREATE TABLE IF NOT EXISTS content_items (
    id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
    kind VARCHAR(32) COLLATE utf8mb4_bin NOT NULL,
    stable_key VARCHAR(80) COLLATE utf8mb4_bin,
    deleted_at DATETIME(6),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE KEY content_key (kind, stable_key),
    KEY content_kind (kind, deleted_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS content_drafts (
    id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
    item_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    locale VARCHAR(35) COLLATE utf8mb4_bin NOT NULL,
    payload JSON NOT NULL,
    schema_version SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    revision INT UNSIGNED NOT NULL,
    updated_by VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE KEY draft_item_locale (item_id, locale),
    CONSTRAINT draft_item FOREIGN KEY (item_id) REFERENCES content_items (id),
    CONSTRAINT draft_language FOREIGN KEY (locale) REFERENCES languages (code),
    CONSTRAINT draft_account FOREIGN KEY (updated_by) REFERENCES admin_users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS content_publications (
    id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
    item_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    locale VARCHAR(35) COLLATE utf8mb4_bin NOT NULL,
    draft_revision INT UNSIGNED NOT NULL,
    snapshot JSON NOT NULL,
    schema_version SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0,
    category_id VARCHAR(64) COLLATE utf8mb4_bin,
    is_open BOOLEAN NOT NULL DEFAULT TRUE,
    published_by VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    published_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE KEY publication_draft (item_id, locale, draft_revision),
    UNIQUE KEY publication_target (item_id, locale, id),
    KEY publication_view (locale, sort_order, item_id),
    CONSTRAINT publication_item FOREIGN KEY (item_id) REFERENCES content_items (id),
    CONSTRAINT publication_language FOREIGN KEY (locale) REFERENCES languages (code),
    CONSTRAINT publication_category FOREIGN KEY (category_id) REFERENCES content_items (id),
    CONSTRAINT publication_account FOREIGN KEY (published_by) REFERENCES admin_users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS publication_heads (
    item_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    locale VARCHAR(35) COLLATE utf8mb4_bin NOT NULL,
    publication_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    visibility BOOLEAN NOT NULL,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    PRIMARY KEY (item_id, locale),
    KEY head_locale (locale, visibility, item_id),
    CONSTRAINT head_publication FOREIGN KEY (item_id, locale, publication_id)
        REFERENCES content_publications (item_id, locale, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS publication_refs (
    publication_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    target_item_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    PRIMARY KEY (publication_id, target_item_id),
    FOREIGN KEY (publication_id) REFERENCES content_publications (id),
    FOREIGN KEY (target_item_id) REFERENCES content_items (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS media_assets (
    id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
    storage_key VARCHAR(255) COLLATE utf8mb4_bin NOT NULL UNIQUE,
    mime_type VARCHAR(80) NOT NULL,
    size BIGINT UNSIGNED NOT NULL,
    width INT UNSIGNED NOT NULL,
    height INT UNSIGNED NOT NULL,
    created_by VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (created_by) REFERENCES admin_users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS draft_media_refs (
    draft_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    asset_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    PRIMARY KEY (draft_id, asset_id),
    FOREIGN KEY (draft_id) REFERENCES content_drafts (id),
    FOREIGN KEY (asset_id) REFERENCES media_assets (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS publication_media_refs (
    publication_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    asset_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    PRIMARY KEY (publication_id, asset_id),
    FOREIGN KEY (publication_id) REFERENCES content_publications (id),
    FOREIGN KEY (asset_id) REFERENCES media_assets (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS leads (
    id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
    type VARCHAR(32) COLLATE utf8mb4_bin NOT NULL,
    locale VARCHAR(35) COLLATE utf8mb4_bin NOT NULL,
    source_path VARCHAR(500) NOT NULL,
    related_item_id VARCHAR(64) COLLATE utf8mb4_bin,
    name VARCHAR(120) NOT NULL,
    phone VARCHAR(40) NOT NULL DEFAULT '',
    email VARCHAR(254) NOT NULL DEFAULT '',
    payload JSON NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    KEY lead_search (type, created_at, id),
    FOREIGN KEY (locale) REFERENCES languages (code),
    FOREIGN KEY (related_item_id) REFERENCES content_items (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS idempotency_records (
    scope VARCHAR(180) COLLATE utf8mb4_bin NOT NULL,
    key_hash BINARY(32) NOT NULL,
    request_hash BINARY(32) NOT NULL,
    result_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    PRIMARY KEY (scope, key_hash),
    KEY idempotency_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    actor_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    action VARCHAR(48) NOT NULL,
    object_type VARCHAR(48) NOT NULL,
    object_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    request_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    result VARCHAR(60) NOT NULL DEFAULT 'success',
    KEY audit_object (object_type, object_id, created_at),
    FOREIGN KEY (actor_id) REFERENCES admin_users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
