UPDATE master_users
SET must_change_password=1,temporary_password_expires_at=datetime('now','+7 days')
WHERE id=(SELECT master_user_id FROM master_bootstrap_claim WHERE singleton=1);

DELETE FROM master_sessions
WHERE master_user_id=(SELECT master_user_id FROM master_bootstrap_claim WHERE singleton=1);
