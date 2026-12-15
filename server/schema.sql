-- Bitiruv bazasi (Cloudflare D1)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tg_id TEXT UNIQUE,
  tg_name TEXT,
  tg_user TEXT,
  notify INTEGER DEFAULT 1,
  created INTEGER,
  last_seen INTEGER,      -- oxirgi faollik (bot yoki sayt)
  alf INTEGER DEFAULT 1,  -- bot xabarlari alifbosi: 1 = yangi (Ö, Ğ, Ş, Ç), 0 = eski
  site INTEGER DEFAULT 0, -- 1 = saytga (kabinetga) kirgan, 0 = faqat botda /start bosgan
  nomail INTEGER DEFAULT 0, -- 1 = /stop bosgan (rassilka yuborilmaydi)
  blocked INTEGER DEFAULT 0 -- 1 = botni bloklagan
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
  created INTEGER, paid_at INTEGER, done_at INTEGER,
  receipt_at INTEGER,     -- mijoz botga chek yuborgan vaqt
  redo INTEGER DEFAULT -1, -- qayta yozilayotgan qism raqami (-1 = yo'q)
  redos INTEGER DEFAULT 0, -- bepul qayta yozishlar soni
  reminded INTEGER DEFAULT 0 -- to'lov eslatmasi yuborilganmi
);
CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS orders_status ON orders(status);
CREATE TABLE IF NOT EXISTS codes (code TEXT PRIMARY KEY, used INTEGER DEFAULT 0, order_id TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);
-- Tashrif statistikasi: kun (Toshkent vaqti), brauzer belgisi, hodisa (v = saytga kirdi, w = ish turini tanladi, l = hisobga kirdi)
CREATE TABLE IF NOT EXISTS hits (day TEXT, vid TEXT, ev TEXT, PRIMARY KEY(day, vid, ev));
CREATE TABLE IF NOT EXISTS promos (code TEXT PRIMARY KEY, pct INTEGER, until INTEGER DEFAULT 0, max_uses INTEGER DEFAULT 0, used INTEGER DEFAULT 0, active INTEGER DEFAULT 1, created INTEGER);
CREATE TABLE IF NOT EXISTS casts (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT, target TEXT, created INTEGER, total INTEGER, last_id INTEGER DEFAULT 0, sent INTEGER DEFAULT 0, failed INTEGER DEFAULT 0, done INTEGER DEFAULT 0, lock_until INTEGER DEFAULT 0);
-- Sharhlar: asked = bot so'ragan vaqt, created = baho qo'yilgan vaqt, shown = bosh sahifada ko'rsatiladimi
CREATE TABLE IF NOT EXISTS reviews (order_id TEXT PRIMARY KEY, user_id INTEGER, stars INTEGER, text TEXT, asked INTEGER, created INTEGER, shown INTEGER DEFAULT 0);
INSERT OR IGNORE INTO promos(code,pct,created) VALUES('TALABA10',10,0),('DOST10',10,0);
