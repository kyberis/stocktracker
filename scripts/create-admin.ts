/**
 * Create (or reset) the owner/admin account of a self-hosted trefolio.
 * Used by the setup wizard (`npm run setup`); safe to run again.
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='…' npm run db:create-admin
 *
 * The account is created with a verified email, approved registration and the
 * top plan, so a fresh install works without an email provider or an IdP.
 * SEED_DEMO=1 also loads the synthetic demo portfolio into the account.
 */
import { randomUUID } from "node:crypto";

import { ensureInitialized } from "../src/lib/db/client";
import { hashPassword } from "../src/lib/auth/password";
import { seedTransactionsForUser } from "../src/lib/db/seed";

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  const displayName = (process.env.ADMIN_NAME ?? "").trim() || email.split("@")[0];
  if (!email.includes("@")) throw new Error("Set ADMIN_EMAIL to a valid email address.");
  if (password.length < 8) throw new Error("Set ADMIN_PASSWORD (at least 8 characters).");

  const username = email.split("@")[0].replace(/[^a-z0-9_.-]/g, "").slice(0, 30) || "admin";
  const client = await ensureInitialized();
  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();

  const existing = await client.execute({
    sql: "SELECT id FROM users WHERE lower(email) = ? LIMIT 1",
    args: [email],
  });

  if (existing.rows.length > 0) {
    const id = String(existing.rows[0].id);
    await client.execute({
      sql: `UPDATE users
               SET password_hash = ?, role = 'admin', plan = 'wealth', email_verified = 1,
                   must_change_password = 0, registration_approved_at = ?
             WHERE id = ?`,
      args: [passwordHash, now, id],
    });
    console.log(`Updated admin ${email}`);
    await ensurePortfolio(client, id);
    return;
  }

  const id = randomUUID();
  await client.execute({
    sql: `INSERT INTO users (
            id, username, password_hash, role, must_change_password,
            ai_calls_reset_at, email, display_name, avatar_url, auth_provider,
            google_id, apple_id, email_verified, plan, idp_sub, registration_approved_at
          ) VALUES (?, ?, ?, 'admin', 0, datetime('now'), ?, ?, '', 'credentials', '', '', 1, 'wealth', '', ?)`,
    args: [id, username, passwordHash, email, displayName, now],
  });
  await client.execute({
    sql: `INSERT INTO user_settings (user_id, provider, alpha_vantage_api_key, language)
          VALUES (?, 'yahoo', '', 'en')`,
    args: [id],
  });
  console.log(`Created admin ${email}`);
  await ensurePortfolio(client, id);
}

async function ensurePortfolio(client: Awaited<ReturnType<typeof ensureInitialized>>, userId: string) {
  await client.execute({
    sql: "INSERT OR IGNORE INTO portfolios (id, user_id, name, is_default, sort_order) SELECT ?, ?, 'My Portfolio', 1, 0 WHERE NOT EXISTS (SELECT 1 FROM portfolios WHERE user_id = ?)",
    args: [randomUUID(), userId, userId],
  });
  if (process.env.SEED_DEMO !== "1") return;
  const row = await client.execute({
    sql: "SELECT id FROM portfolios WHERE user_id = ? ORDER BY is_default DESC LIMIT 1",
    args: [userId],
  });
  const txCount = await client.execute({ sql: "SELECT COUNT(*) AS n FROM transactions WHERE user_id = ?", args: [userId] });
  if (Number(txCount.rows[0]?.n ?? 0) > 0) return;
  const n = await seedTransactionsForUser(client, userId, String(row.rows[0].id));
  console.log(`Loaded ${n} demo transactions`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
