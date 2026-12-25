# LUJAYN API — Cloudflare Worker + D1

Status: **written and locally testable, not deployed.** Deployment needs the Cloudflare
session in the cloud browser, or a token with Workers Scripts:Edit + D1:Edit and the
account id.

## What is here

| File | Purpose |
| --- | --- |
| `wrangler.toml` | Worker config, D1 binding `DB`, R2 binding `MEDIA` for images |
| `schema.sql` | Tables + indexes. Every filtered column is indexed. |
| `src/index.js` | The API: auth, sessions, roles, rate limits, validation, audit |
| `.github/workflows/d1-backup.yml` | Nightly `wrangler d1 export` to an artifact + a `backups` branch |

## Design rules this follows

1. **Images never go into D1.** Bytes live in R2; D1 keeps the key, the SHA-256 and the metadata.
2. **No `SELECT *`.** Every list endpoint names its columns and paginates (default 20, max 50).
3. **Every filtered field has an index** — type, grade, city, height, status.
4. **Validation runs on the server**, not only in the browser: strings, ints, enums, email, languages, work types.
5. **Passwords**: PBKDF2-SHA256, 210k iterations, 16-byte random salt, per-user iteration count stored so it can be raised later.
6. **Sessions**: 32 random bytes, stored only as SHA-256, HttpOnly + Secure + SameSite=Lax, 7 days.
7. **Rate limits in D1**: signup 5/hour/IP, login 10/15min/IP and 6/15min/account, briefs 20/hour/IP.
8. **Roles**: `talent` reads and writes only its own row; `brand` reads public accepted rows; `admin` sees the queue and decides.
9. **Audit**: every write logs actor, action, subject and time.
10. **Turnstile** instead of a captcha; if `TURNSTILE_SECRET` is unset the check is skipped rather than faked.

## Deploy

```bash
cd worker
npx wrangler d1 create lujayn            # copy the database_id into wrangler.toml
npx wrangler d1 execute lujayn --remote --file=schema.sql
npx wrangler secret put TURNSTILE_SECRET
npx wrangler deploy
```

Then in the Pages project (or a route) point `/api/*` at the Worker.

## Verify locally without an account

```bash
npx wrangler d1 execute lujayn --local --file=schema.sql
npx wrangler dev --local --port 8787
curl -s localhost:8787/api/health
```

## Load test

`node seed.mjs 2000` writes 2,000 synthetic profiles into the local D1 and then times
`/api/talent` with filters, so the numbers reported are measured, not assumed.
