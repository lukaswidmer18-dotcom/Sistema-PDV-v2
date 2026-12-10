ALTER TABLE users ADD COLUMN username_key TEXT;
UPDATE users SET username_key = lower(trim(username)) WHERE username_key IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_username_key_idx ON users(username_key);
