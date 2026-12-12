ALTER TABLE master_users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0,1));
ALTER TABLE master_users ADD COLUMN temporary_password_expires_at TEXT;
