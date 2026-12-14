import { randomUUID } from "crypto";
import { mkdirSync } from "fs";
import path from "path";
import { createClient, type Client } from "@libsql/client";
import bcrypt from "bcryptjs";
import { runMigrations } from "./migrations";
import { ADMIN_DEFAULT_USERNAME, ADMIN_DEFAULT_PASSWORD, BCRYPT_ROUNDS } from "./helpers";
import { seedTransactionsForUser } from "./seed";
import { getEffectiveTursoDatabaseUrl } from "./turso-env";

let _client: Client | null = null;
let _initPromise: Promise<Client> | null = null;
let _isLocal = false;

function tursoAuthToken(): string | undefined {
  return (
    process.env.TREFOLIO_TURSO_AUTH_TOKEN ||
    process.env.STOCKTRACKER_TURSO_AUTH_TOKEN ||
    process.env.stocktracker_TURSO_AUTH_TOKEN
  );
}

function getClient(): Client {
  if (_client) return _client;

  const tursoUrl = getEffectiveTursoDatabaseUrl();
  const tursoToken = tursoAuthToken();

  if (process.env.VERCEL && !tursoUrl) {
    throw new Error(
      "Turso database URL is required on Vercel (npm run build runs migrations). Set TREFOLIO_TURSO_DATABASE_URL or STOCKTRACKER_TURSO_DATABASE_URL for Production, Preview, and Development scopes so the build step can reach your database."
    );
  }

  if (
    process.env.VERCEL &&
    tursoUrl &&
    !tursoToken &&
    /^(libsql:|https:)/i.test(tursoUrl.trim())
  ) {
    throw new Error(
      "Turso auth token is required on Vercel when using a remote libsql URL. Set TREFOLIO_TURSO_AUTH_TOKEN or STOCKTRACKER_TURSO_AUTH_TOKEN for the same scopes as the database URL."
    );
  }

  if (tursoUrl) {
    _client = createClient({
      url: tursoUrl,
      authToken: tursoToken,
    });
  } else {
    _isLocal = true;
    // TREFOLIO_DATA_DIR: where the SQLite file lives (the Docker image points it at a volume).
    const dataDir = process.env.TREFOLIO_DATA_DIR?.trim() || path.join(process.cwd(), "data");
    mkdirSync(dataDir, { recursive: true });
    _client = createClient({
      url: `file:${path.join(dataDir, "trefolio.db")}`,
    });
  }

  return _client;
}

async function ensureAdminUser(client: Client) {
  const passwordHash = bcrypt.hashSync(ADMIN_DEFAULT_PASSWORD, BCRYPT_ROUNDS);
  const existing = await client.execute({
    sql: "SELECT id FROM users WHERE username = ?",
    args: [ADMIN_DEFAULT_USERNAME],
  });
  const isNew = existing.rows.length === 0;
  const adminId = (existing.rows[0]?.id as string) || randomUUID();

  const stmts = [
    {
      sql: `INSERT OR IGNORE INTO users (id, username, password_hash, role, must_change_password, ai_calls_reset_at, registration_approved_at)
            VALUES (?, ?, ?, 'admin', 1, datetime('now'), datetime('now'))`,
      args: [adminId, ADMIN_DEFAULT_USERNAME, passwordHash],
    },
    {
      sql: `INSERT OR IGNORE INTO user_settings (user_id, provider, alpha_vantage_api_key, language)
            VALUES (?, 'yahoo', '', 'en')`,
      args: [adminId],
    },
    {
      // Admin is seeded after migrations, so v157's backfill never sees this row.
      sql: `UPDATE users SET registration_approved_at = datetime('now')
            WHERE username = ? AND (registration_approved_at IS NULL OR trim(registration_approved_at) = '')`,
      args: [ADMIN_DEFAULT_USERNAME],
    },
  ];

  if (!isNew && (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test")) {
    stmts.push({
      sql: "UPDATE users SET password_hash = ? WHERE id = ?",
      args: [passwordHash, adminId],
    });
  }

  await client.batch(stmts, "write");

  if (isNew) {
    const pId = randomUUID();
    await client.execute({
      sql: "INSERT OR IGNORE INTO portfolios (id, user_id, name, is_default, sort_order) VALUES (?, ?, 'My Portfolio', 1, 0)",
      args: [pId, adminId],
    });
    const pRow = await client.execute({
      sql: "SELECT id FROM portfolios WHERE user_id = ? AND is_default = 1",
      args: [adminId],
    });
    const portfolioId = (pRow.rows[0]?.id as string) || pId;
    await seedTransactionsForUser(client, adminId, portfolioId);
  }
}

async function initWithRetry(client: Client, retries = 4): Promise<void> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      if (_isLocal) {
        await client.execute("PRAGMA busy_timeout=10000");
        await client.execute("PRAGMA journal_mode=WAL");
      }
      await runMigrations(client);
      // Self-hosted installs created by `npm run setup` set DISABLE_DEFAULT_ADMIN=true
      // and get a real owner account (scripts/create-admin.ts) instead of admin/admin.
      if (process.env.DISABLE_DEFAULT_ADMIN?.trim().toLowerCase() !== "true") {
        await ensureAdminUser(client);
      }
      return;
    } catch (err: unknown) {
      const isBusy = err instanceof Error && err.message.includes("SQLITE_BUSY");
      if (!isBusy || attempt === retries) throw err;
      const delay = 500 * Math.pow(2, attempt); // 500, 1000, 2000, 4000ms
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}

export async function ensureInitialized(): Promise<Client> {
  if (_initPromise) return _initPromise;

  _initPromise = (async () => {
    const client = getClient();
    try {
      await initWithRetry(client);
    } catch (err) {
      _initPromise = null;
      console.error("Database initialization failed:", err);
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(`Database initialization failed after retries: ${detail}`, { cause: err });
    }
    return client;
  })();

  return _initPromise;
}
