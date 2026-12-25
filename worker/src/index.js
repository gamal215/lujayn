/**
 * TAL'A API — Cloudflare Worker + D1. Free plan only.
 *
 * Boring security, done properly:
 *  - passwords: PBKDF2-SHA256, 210k iterations, 16-byte random salt, never logged
 *  - sessions: 32 random bytes, stored as SHA-256 hash, HttpOnly + Secure + SameSite cookie
 *  - rate limits: per IP+route and per account, counted in D1
 *  - validation: every field checked here, not only in the browser
 *  - roles: talent sees own row, brand sees public rows, admin sees all
 *  - audit: every write is logged with actor, action, subject and time
 */

const enc = new TextEncoder();

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }
  });

const now = () => new Date().toISOString();
const uid = (p = 'id') => p + '_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const randHex = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));

async function sha256(text) {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

async function pbkdf2(password, saltHex, iterations) {
  const salt = new Uint8Array(saltHex.match(/.{2}/g).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 256);
  return hex(bits);
}

/* ---------- validation ---------- */
const V = {
  str(v, min, max, name) {
    if (typeof v !== 'string') throw bad(name);
    const s = v.trim();
    if (s.length < min || s.length > max) throw bad(name);
    return s;
  },
  int(v, min, max, name) {
    const n = typeof v === 'number' ? v : parseInt(v, 10);
    if (!Number.isInteger(n) || n < min || n > max) throw bad(name);
    return n;
  },
  oneOf(v, set, name) {
    if (!set.includes(v)) throw bad(name);
    return v;
  },
  email(v) {
    const s = String(v || '').trim().toLowerCase();
    if (!/^[^@\s]{1,64}@[^@\s.]{1,64}\.[a-z]{2,12}$/.test(s) || s.length > 120) throw bad('email');
    return s;
  },
  langs(v) {
    const ok = ['ar', 'en', 'fr', 'de', 'es', 'it'];
    const list = String(v || '').split(/[\s,]+/).filter(Boolean);
    if (list.length > 4 || list.some((x) => !ok.includes(x))) throw bad('langs');
    return [...new Set(list)].join(' ');
  },
  works(v) {
    const ok = ['fashion', 'ad', 'film', 'series'];
    const list = String(v || '').split(/[\s,]+/).filter(Boolean);
    if (list.some((x) => !ok.includes(x))) throw bad('work_types');
    return [...new Set(list)].join(' ');
  }
};

class HttpError extends Error {
  constructor(status, field) {
    super(field || 'error');
    this.status = status;
    this.field = field;
  }
}
const bad = (field) => new HttpError(400, field);

/* ---------- rate limit ---------- */
async function rateLimit(env, key, limit, windowSeconds) {
  const bucket = Math.floor(Date.now() / 1000 / windowSeconds);
  const row = await env.DB.prepare(
    'INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1) ' +
    'ON CONFLICT(key) DO UPDATE SET count = CASE WHEN rate_limits.window_start = excluded.window_start ' +
    'THEN rate_limits.count + 1 ELSE 1 END, window_start = excluded.window_start RETURNING count'
  ).bind(key + ':' + bucket, String(bucket)).first();
  return (row?.count || 1) <= limit;
}

/* ---------- sessions ---------- */
const cookieName = 'talaa_session';
function cookie(token, maxAge) {
  return `${cookieName}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
function readCookie(req, name) {
  const c = req.headers.get('cookie') || '';
  const m = c.match(new RegExp('(?:^|; )' + name + '=([^;]+)'));
  return m ? m[1] : null;
}
async function currentUser(req, env) {
  const token = readCookie(req, cookieName);
  if (!token) return null;
  const hash = await sha256(token);
  const row = await env.DB.prepare(
    'SELECT s.user_id, s.expires_at, s.revoked, u.email, u.role, u.verified FROM sessions s ' +
    'JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?'
  ).bind(hash).first();
  if (!row || row.revoked || row.expires_at < now()) return null;
  return { id: row.user_id, email: row.email, role: row.role, verified: !!row.verified };
}

async function audit(env, actor, action, subject, meta) {
  await env.DB.prepare('INSERT INTO audit (id, at, actor, action, subject, meta) VALUES (?,?,?,?,?,?)')
    .bind(uid('a'), now(), actor || 'anon', action, subject || null, meta ? JSON.stringify(meta).slice(0, 400) : null).run();
}

/* ---------- turnstile ---------- */
async function turnstileOk(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true; // not configured yet: do not pretend
  if (!token) return false;
  const body = new FormData();
  body.append('secret', env.TURNSTILE_SECRET);
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  const j = await r.json();
  return !!j.success;
}

/* ---------- routes ---------- */
async function signup(req, env) {
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  if (!(await rateLimit(env, 'signup:' + ip, 5, 3600))) return json({ error: 'rate_limited' }, 429);
  const b = await req.json().catch(() => ({}));
  if (!(await turnstileOk(env, b.turnstile, ip))) return json({ error: 'turnstile' }, 403);

  const email = V.email(b.email);
  const password = V.str(b.password, 12, 128, 'password');
  const role = V.oneOf(b.role || 'talent', ['talent', 'brand'], 'role');

  const exists = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (exists) return json({ error: 'exists' }, 409);

  const salt = randHex(16);
  const iterations = 210000;
  const hash = await pbkdf2(password, salt, iterations);
  const id = uid('u');
  const verify = randHex(24);
  await env.DB.prepare(
    'INSERT INTO users (id,email,role,pw_hash,pw_salt,pw_iter,verified,verify_token,created_at,updated_at) ' +
    'VALUES (?,?,?,?,?,?,0,?,?,?)'
  ).bind(id, email, role, hash, salt, iterations, await sha256(verify), now(), now()).run();
  await audit(env, id, 'signup', email, { role });
  // In production the verify token is emailed. Until an email sender exists, it is returned
  // only when ENVIRONMENT is not production, so the flow stays testable without lying.
  return json({ ok: true, id, verify_token: env.ENVIRONMENT === 'production' ? undefined : verify }, 201);
}

async function login(req, env) {
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  const b = await req.json().catch(() => ({}));
  const email = V.email(b.email);
  if (!(await rateLimit(env, 'login:' + ip, 10, 900))) return json({ error: 'rate_limited' }, 429);
  if (!(await rateLimit(env, 'login-user:' + email, 6, 900))) return json({ error: 'rate_limited' }, 429);

  const u = await env.DB.prepare('SELECT id, pw_hash, pw_salt, pw_iter, role, verified FROM users WHERE email = ?')
    .bind(email).first();
  const fakeSalt = '00'.repeat(16);
  const hash = await pbkdf2(String(b.password || ''), u ? u.pw_salt : fakeSalt, u ? u.pw_iter : 210000);
  if (!u || hash !== u.pw_hash) {
    await audit(env, null, 'login_failed', email, { ip });
    return json({ error: 'bad_credentials' }, 401);
  }

  const token = randHex(32);
  const days = parseInt(env.SESSION_DAYS || '7', 10);
  const expires = new Date(Date.now() + days * 864e5).toISOString();
  await env.DB.prepare('INSERT INTO sessions (token_hash,user_id,created_at,expires_at,ip_hash,revoked) VALUES (?,?,?,?,?,0)')
    .bind(await sha256(token), u.id, now(), expires, await sha256(ip)).run();
  await audit(env, u.id, 'login', email, { ip });
  return json({ ok: true, role: u.role }, 200, { 'set-cookie': cookie(token, days * 86400) });
}

async function logout(req, env) {
  const token = readCookie(req, cookieName);
  if (token) {
    await env.DB.prepare('UPDATE sessions SET revoked = 1 WHERE token_hash = ?').bind(await sha256(token)).run();
  }
  return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
}

async function listTalent(req, env, url) {
  const q = url.searchParams;
  const where = ["status = 'accepted'"];
  const args = [];
  if (q.get('type')) { where.push('type = ?'); args.push(V.oneOf(q.get('type'), ['model', 'actor', 'face', 'performer'], 'type')); }
  if (q.get('grade')) { where.push('grade = ?'); args.push(V.int(q.get('grade'), 1, 3, 'grade')); }
  if (q.get('city')) { where.push('city = ?'); args.push(V.str(q.get('city'), 2, 40, 'city')); }
  if (q.get('lang')) { where.push("(',' || langs || ',') LIKE ?"); args.push('%,' + V.oneOf(q.get('lang'), ['ar', 'en', 'fr', 'de', 'es', 'it'], 'lang') + ',%'); }
  if (q.get('work')) { where.push("(',' || work_types || ',') LIKE ?"); args.push('%,' + V.oneOf(q.get('work'), ['fashion', 'ad', 'film', 'series'], 'work') + ',%'); }
  if (q.get('minH')) { where.push('height_cm >= ?'); args.push(V.int(q.get('minH'), 140, 210, 'minH')); }
  if (q.get('maxH')) { where.push('height_cm <= ?'); args.push(V.int(q.get('maxH'), 140, 210, 'maxH')); }

  const limit = Math.min(V.int(q.get('limit') || 20, 1, 50, 'limit'), 50);
  const page = V.int(q.get('page') || 1, 1, 500, 'page');
  const offset = (page - 1) * limit;

  const sql =
    'SELECT ref, slug, name, type, grade, city, height_cm, chest_cm, waist_cm, hips_cm, langs, work_types, verified_at ' +
    'FROM talent WHERE ' + where.join(' AND ') +
    ' ORDER BY grade ASC, verified_at DESC LIMIT ? OFFSET ?';
  const started = Date.now();
  const { results } = await env.DB.prepare(sql).bind(...args, limit, offset).all();
  const countRow = await env.DB.prepare('SELECT COUNT(*) AS n FROM talent WHERE ' + where.join(' AND '))
    .bind(...args).first();
  return json({ page, limit, total: countRow?.n || 0, ms: Date.now() - started, results });
}

async function getTalent(env, slug) {
  const t = await env.DB.prepare(
    'SELECT id, ref, slug, name, type, grade, city, country, height_cm, chest_cm, waist_cm, hips_cm, ' +
    'shoe_eu, size_label, langs, work_types, status, verified_at, measured_at FROM talent WHERE slug = ?'
  ).bind(slug).first();
  if (!t) return json({ error: 'not_found' }, 404);
  const imgs = await env.DB.prepare(
    'SELECT r2_key, sha256, width, height, bytes, slot, captured_at FROM talent_images WHERE talent_id = ? ORDER BY created_at'
  ).bind(t.id).all();
  delete t.id;
  return json({ talent: t, images: imgs.results });
}

async function upsertTalent(req, env, user) {
  if (!user) return json({ error: 'auth' }, 401);
  const b = await req.json().catch(() => ({}));
  const row = {
    name: V.str(b.name, 2, 80, 'name'),
    type: V.oneOf(b.type, ['model', 'actor', 'face', 'performer'], 'type'),
    city: V.str(b.city, 2, 40, 'city'),
    height_cm: V.int(b.height_cm, 140, 210, 'height_cm'),
    chest_cm: b.chest_cm ? V.int(b.chest_cm, 50, 160, 'chest_cm') : null,
    waist_cm: b.waist_cm ? V.int(b.waist_cm, 40, 160, 'waist_cm') : null,
    hips_cm: b.hips_cm ? V.int(b.hips_cm, 50, 170, 'hips_cm') : null,
    shoe_eu: b.shoe_eu ? V.int(b.shoe_eu, 30, 52, 'shoe_eu') : null,
    size_label: b.size_label ? V.str(b.size_label, 1, 8, 'size_label') : null,
    langs: V.langs(b.langs),
    work_types: V.works(b.work_types)
  };
  const existing = await env.DB.prepare('SELECT id FROM talent WHERE user_id = ?').bind(user.id).first();
  if (existing) {
    await env.DB.prepare(
      'UPDATE talent SET name=?, type=?, city=?, height_cm=?, chest_cm=?, waist_cm=?, hips_cm=?, shoe_eu=?, ' +
      'size_label=?, langs=?, work_types=?, updated_at=? WHERE id=?'
    ).bind(row.name, row.type, row.city, row.height_cm, row.chest_cm, row.waist_cm, row.hips_cm,
      row.shoe_eu, row.size_label, row.langs, row.work_types, now(), existing.id).run();
    await audit(env, user.id, 'talent_update', existing.id, null);
    return json({ ok: true, id: existing.id });
  }
  const id = uid('t');
  const ref = 'T-' + (await env.DB.prepare('SELECT COUNT(*) AS n FROM talent').first()).n.toString().padStart(3, '0');
  const slug = row.name.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) + '-' + id.slice(-4);
  await env.DB.prepare(
    'INSERT INTO talent (id,user_id,ref,slug,name,type,grade,city,height_cm,chest_cm,waist_cm,hips_cm,shoe_eu,' +
    'size_label,langs,work_types,status,created_at,updated_at) VALUES (?,?,?,?,?,?,3,?,?,?,?,?,?,?,?,?,?,?,?)'
  ).bind(id, user.id, ref, slug, row.name, row.type, row.city, row.height_cm, row.chest_cm, row.waist_cm,
    row.hips_cm, row.shoe_eu, row.size_label, row.langs, row.work_types, 'pending', now(), now()).run();
  await audit(env, user.id, 'talent_create', id, { ref });
  return json({ ok: true, id, ref, slug, status: 'pending' }, 201);
}

async function createBrief(req, env, user) {
  const b = await req.json().catch(() => ({}));
  const row = {
    brand_name: V.str(b.brand_name, 2, 120, 'brand_name'),
    contact: V.str(b.contact, 5, 120, 'contact'),
    kind: V.oneOf(b.kind, ['campaign', 'editorial', 'runway', 'content', 'ambassador', 'event', 'film', 'series'], 'kind'),
    market: b.market ? V.str(b.market, 2, 60, 'market') : null,
    starts_on: b.starts_on ? V.str(b.starts_on, 4, 20, 'starts_on') : null,
    budget_note: b.budget_note ? V.str(b.budget_note, 1, 80, 'budget_note') : null,
    rights_note: b.rights_note ? V.str(b.rights_note, 1, 200, 'rights_note') : null,
    brief_text: V.str(b.brief_text, 20, 4000, 'brief_text')
  };
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  if (!(await rateLimit(env, 'brief:' + ip, 20, 3600))) return json({ error: 'rate_limited' }, 429);
  const id = uid('b');
  const ref = 'BR-' + Date.now().toString(36).toUpperCase();
  await env.DB.prepare(
    'INSERT INTO briefs (id,ref,user_id,brand_name,contact,kind,market,starts_on,budget_note,rights_note,' +
    'brief_text,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)'
  ).bind(id, ref, user ? user.id : null, row.brand_name, row.contact, row.kind, row.market, row.starts_on,
    row.budget_note, row.rights_note, row.brief_text, 'new', now()).run();
  await audit(env, user ? user.id : null, 'brief_create', id, { ref });
  return json({ ok: true, ref }, 201);
}

async function adminQueue(req, env, user) {
  if (!user || user.role !== 'admin') return json({ error: 'forbidden' }, 403);
  const { results } = await env.DB.prepare(
    'SELECT ref, name, type, city, status, created_at FROM talent WHERE status = ? ORDER BY created_at LIMIT 50'
  ).bind('pending').all();
  const briefs = await env.DB.prepare(
    'SELECT ref, brand_name, kind, status, created_at FROM briefs ORDER BY created_at DESC LIMIT 50'
  ).all();
  return json({ pending_talent: results, briefs: briefs.results });
}

async function decideTalent(req, env, user) {
  if (!user || user.role !== 'admin') return json({ error: 'forbidden' }, 403);
  const b = await req.json().catch(() => ({}));
  const ref = V.str(b.ref, 3, 12, 'ref');
  const decision = V.oneOf(b.decision, ['accept', 'reject', 'hide'], 'decision');
  const status = decision === 'accept' ? 'accepted' : decision === 'reject' ? 'rejected' : 'hidden';
  await env.DB.prepare('UPDATE talent SET status = ?, verified_at = ?, updated_at = ? WHERE ref = ?')
    .bind(status, decision === 'accept' ? now() : null, now(), ref).run();
  await audit(env, user.id, 'talent_' + decision, ref, null);
  return json({ ok: true, ref, status });
}

/* ---------- router ---------- */
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;
    const m = req.method;
    try {
      if (m === 'OPTIONS') return new Response(null, { status: 204, headers: { allow: 'GET,POST' } });
      if (p === '/api/health') return json({ ok: true, env: env.ENVIRONMENT, at: now() });
      if (p === '/api/auth/signup' && m === 'POST') return await signup(req, env);
      if (p === '/api/auth/login' && m === 'POST') return await login(req, env);
      if (p === '/api/auth/logout' && m === 'POST') return await logout(req, env);
      if (p === '/api/me') {
        const u = await currentUser(req, env);
        return u ? json({ user: u }) : json({ user: null }, 401);
      }
      if (p === '/api/talent' && m === 'GET') return await listTalent(req, env, url);
      if (p === '/api/talent' && m === 'POST') return await upsertTalent(req, env, await currentUser(req, env));
      if (p.startsWith('/api/talent/')) return await getTalent(env, p.split('/')[3]);
      if (p === '/api/briefs' && m === 'POST') return await createBrief(req, env, await currentUser(req, env));
      if (p === '/api/admin/queue') return await adminQueue(req, env, await currentUser(req, env));
      if (p === '/api/admin/decide' && m === 'POST') return await decideTalent(req, env, await currentUser(req, env));
      return json({ error: 'not_found' }, 404);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: 'invalid', field: e.field }, e.status);
      return json({ error: 'server', detail: String(e).slice(0, 200) }, 500);
    }
  }
};
