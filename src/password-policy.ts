export type PasswordState = { must_change_password: number; temporary_password_expires_at: string | null };

/** Mesmo formato do `datetime('now')` do D1 ("AAAA-MM-DD HH:MM:SS", UTC), para comparar como texto. */
export function d1Timestamp(now: Date): string {
  return now.toISOString().slice(0, 19).replace("T", " ");
}

export function temporaryPasswordExpired(user: PasswordState, now: Date): boolean {
  return Boolean(user.must_change_password && user.temporary_password_expires_at && user.temporary_password_expires_at <= d1Timestamp(now));
}

/** Enquanto a senha é provisória (vencida ou não), só a tela de criar a senha pessoal pode funcionar (ticket 24, item 7). */
export function passwordChangePending(user: PasswordState): boolean {
  return Boolean(user.must_change_password);
}
