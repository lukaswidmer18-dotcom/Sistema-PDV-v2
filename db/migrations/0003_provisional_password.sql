ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN temporary_password_expires_at TEXT;
ALTER TABLE users ADD COLUMN first_access_at TEXT;
