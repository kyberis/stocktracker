# miner-monitor

> Stores a home Bitcoin miner's metrics and charts them at `/miner`.

## 1. Summary
A NerdAxe / NerdQAxe pushes a sample every 15 s straight from its firmware. trefolio
answers the InfluxDB v2 calls the firmware already makes, so there is no InfluxDB
server, no collector at home and no custom firmware.

## 2. Status
- **Tier:** all plans, off by default
- **Feature flag:** `miner_monitor_enabled` (page, nav and creating miners; intake keeps working while it is off)
- **Health:** yellow (tested with simulated firmware requests, not yet with a physical miner)
- **Owning skill:** none

## 3. Entry points
| Type | Path | Notes |
|------|------|-------|
| Page | `src/app/(app)/miner/page.tsx` | Dashboard and setup. |
| API | [`src/app/api/miners/`](../../src/app/api/miners) | Session-authenticated. |
| API | [`src/app/api/v2/`](../../src/app/api/v2), [`src/app/ping/route.ts`](../../src/app/ping/route.ts) | InfluxDB-compatible intake. Paths are fixed by the firmware. |
| Cron | [`src/lib/compact-snapshots.ts`](../../src/lib/compact-snapshots.ts) | Thins old samples in the daily `compact-snapshots` job. |

## 4. Data model
- `miners`: id, user_id, name, token_hash, created_at.
- `miner_samples`: primary key (miner_id, ts in epoch seconds), one nullable column per metric.
- Full resolution for 30 days, then the last sample of every 10 minutes, kept indefinitely.

## 5. API surface
| Method | Route | Auth | Tier | Description |
|--------|-------|------|------|-------------|
| GET, POST | `/api/miners` | user | Free | List with latest sample; create (returns the token once). |
| GET, DELETE | `/api/miners/[id]` | user | Free | Series and summary by `range`; delete with history. |
| GET | `/ping` | public | — | 204. |
| POST | `/api/v2/write` | miner token | — | One line of line protocol. |
| POST | `/api/v2/query` | miner token | — | Last lifetime counters as CSV; the Flux body is ignored. |
| GET, POST | `/api/v2/buckets` | miner token | — | Any bucket exists. |
| GET | `/api/v2/orgs` | miner token | — | Fixed org. |

## 6. UI surface
- [`src/components/miner/`](../../src/components/miner).

## 7. Business logic
- [`src/lib/miner/influx.ts`](../../src/lib/miner/influx.ts): line parsing, field map, boot CSV.
- [`src/lib/miner/stats.ts`](../../src/lib/miner/stats.ts): ranges, J/TH, energy estimate, gaps.

## 8. External dependencies
- Firmware [`shufps/ESP-Miner-NerdQAxePlus`](https://github.com/shufps/ESP-Miner-NerdQAxePlus) v1.1.2 or later (first release with HTTPS for InfluxDB).
- About 173,000 requests and row writes per miner per month.

## 9. Currency / FX / tax implications
- None: energy is shown in kWh, not money.

## 10. i18n
- en, es, de, fr, nl, pt; other locales fall back to English.

## 11. Permissions / tier gating / rate limits
- `Authorization: Token tfm_…`. Only the hash is stored; the token can write its own miner's samples and read back its last counters, nothing else.
- At most 10 miners per user.

## 12. Telemetry
- Standard `withMetrics` request metrics.

## 13. Edge cases & gotchas
- The firmware builds `URL:port/api/v2/...`, so the intake must live at the domain root and cannot be moved under a prefix.
- It reads settings only at boot. A wrong token makes it stop until the next restart.
- The boot query must return a non-empty body even with no data, or the firmware never starts sending.
- Samples carry no timestamp; server time is used. Samples lost during an outage are not resent.
- Offline means no sample for 90 s.

## 14. Tests
- `src/lib/miner/miner.test.ts` (parser, stats and storage against a real SQLite file).

## 15. Related skills and rules
- Related specs: [compact-snapshots](compact-snapshots.md), [crypto-page](crypto-page.md).

## 16. Open questions / planned work
- Alerts when the miner goes offline or overheats.
