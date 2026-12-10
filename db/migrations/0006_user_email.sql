ALTER TABLE users ADD COLUMN email TEXT;
CREATE INDEX IF NOT EXISTS users_email_idx ON users(email);
