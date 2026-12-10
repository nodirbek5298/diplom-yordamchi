-- Bitiruv bazasi (Cloudflare D1)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tg_id TEXT UNIQUE,
  tg_name TEXT,
  tg_user TEXT,
  notify INTEGER DEFAULT 1,
  created INTEGER,
  last_seen INTEGER,      -- oxirgi faollik (bot yoki sayt)
  site INTEGER DEFAULT 0  -- 1 = saytga (kabinetga) kirgan, 0 = faqat botda /start bosgan
);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER, exp INTEGER);
CREATE TABLE IF NOT EXISTS logins (token TEXT PRIMARY KEY, user_id INTEGER, exp INTEGER);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id INTEGER,
  type TEXT, topic TEXT, params TEXT, plan TEXT, adds TEXT,
  price INTEGER, bill TEXT,
  status TEXT,            -- new | writing | done | error
  code TEXT,
  outline TEXT,           -- JSON: [{t: sarlavha, k: tur}]
  parts TEXT,             -- JSON: yozilgan matnlar
  step INTEGER DEFAULT 0,
  lock_until INTEGER DEFAULT 0,
  err TEXT,
  cost REAL DEFAULT 0,
  created INTEGER, paid_at INTEGER, done_at INTEGER
);
CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS orders_status ON orders(status);
CREATE TABLE IF NOT EXISTS codes (code TEXT PRIMARY KEY, used INTEGER DEFAULT 0, order_id TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);
