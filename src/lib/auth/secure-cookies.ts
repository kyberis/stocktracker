/**
 * Whether auth cookies get the `Secure` flag.
 *
 * On in production, except when the app is served over plain http (APP_BASE_URL
 * starts with http://), as in a self-hosted Docker install at http://localhost:3010:
 * browsers would otherwise drop the cookie and sign-in would loop.
 */
export function shouldUseSecureCookies(): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  const base = process.env.APP_BASE_URL?.trim().toLowerCase() ?? "";
  return !base.startsWith("http://");
}
