/**
 * Bank connections are off for everyone unless the operator lists their email in
 * BANKING_ALLOWED_EMAILS (comma separated). Password accounts never prove they own
 * their address, so the account must also be linked to Google.
 */
export function isBankingAllowed(
  user: { email: string; googleSub: string | null; isGuest: boolean },
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (user.isGuest || !user.googleSub) {
    return false;
  }
  const allowed = (env.BANKING_ALLOWED_EMAILS ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0);
  return allowed.includes(user.email.trim().toLowerCase());
}
