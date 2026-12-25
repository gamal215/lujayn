-- TAL'A — D1 schema. Every filtered field is indexed. No SELECT * anywhere in the API.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  role          TEXT NOT NULL CHECK (role IN ('talent','brand','admin')),
  pw_hash       TEXT NOT NULL,
  pw_salt       TEXT NOT NULL,
  pw_iter       INTEGER NOT NULL,
  verified      INTEGER NOT NULL DEFAULT 0,
  verify_token  TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  ip_hash     TEXT,
  revoked     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT PRIMARY KEY,
  window_start TEXT NOT NULL,
  count        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS talent (
  id           TEXT PRIMARY KEY,
  user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
  ref          TEXT NOT NULL UNIQUE,
  slug         TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  type         TEXT NOT NULL CHECK (type IN ('model','actor','face','performer')),
  grade        INTEGER NOT NULL DEFAULT 3 CHECK (grade BETWEEN 1 AND 3),
  city         TEXT NOT NULL,
  country      TEXT NOT NULL DEFAULT 'EG',
  height_cm    INTEGER NOT NULL,
  chest_cm     INTEGER,
  waist_cm     INTEGER,
  hips_cm      INTEGER,
  shoe_eu      INTEGER,
  size_label   TEXT,
  langs        TEXT NOT NULL DEFAULT '',
  work_types   TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','hidden')),
  verified_at  TEXT,
  measured_at  TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_talent_type   ON talent(type, status);
CREATE INDEX IF NOT EXISTS idx_talent_grade  ON talent(grade, status);
CREATE INDEX IF NOT EXISTS idx_talent_city   ON talent(city, status);
CREATE INDEX IF NOT EXISTS idx_talent_height ON talent(height_cm);
CREATE INDEX IF NOT EXISTS idx_talent_status ON talent(status, grade);

CREATE TABLE IF NOT EXISTS talent_images (
  id          TEXT PRIMARY KEY,
  talent_id   TEXT NOT NULL REFERENCES talent(id) ON DELETE CASCADE,
  r2_key      TEXT NOT NULL,
  sha256      TEXT NOT NULL,
  width       INTEGER,
  height      INTEGER,
  bytes       INTEGER,
  slot        TEXT NOT NULL DEFAULT 'portrait',
  captured_at TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_images_talent ON talent_images(talent_id);
CREATE INDEX IF NOT EXISTS idx_images_sha ON talent_images(sha256);

CREATE TABLE IF NOT EXISTS briefs (
  id          TEXT PRIMARY KEY,
  ref         TEXT NOT NULL UNIQUE,
  user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  brand_name  TEXT NOT NULL,
  contact     TEXT NOT NULL,
  kind        TEXT NOT NULL,
  market      TEXT,
  starts_on   TEXT,
  budget_note TEXT,
  rights_note TEXT,
  brief_text  TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','submitted','closed')),
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_briefs_status ON briefs(status, created_at);

CREATE TABLE IF NOT EXISTS audit (
  id        TEXT PRIMARY KEY,
  at        TEXT NOT NULL,
  actor     TEXT,
  action    TEXT NOT NULL,
  subject   TEXT,
  meta      TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_at ON audit(at);

CREATE TABLE IF NOT EXISTS jobs (
  id         TEXT PRIMARY KEY,
  ref        TEXT NOT NULL UNIQUE,
  kind       TEXT NOT NULL,
  done_on    TEXT NOT NULL,
  talent_ref TEXT,
  rights     TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_done ON jobs(done_on);
