/* Bitiruv — pullik sayt serveri (Cloudflare Worker + D1)
   Maxfiy qiymatlar (Cloudflare → Settings → Variables and Secrets):
   TG_TOKEN, GEMINI_KEY, ADMIN_PASS, (keyin) CLAUDE_KEY, OPENAI_KEY */
import page from '../public/index.html';
import docxLib from '../public/lib/docx.txt';
import pptxLib from '../public/lib/pptx.txt';
import ogImg from '../public/og.jpg';
import favPng from '../public/fav32.png';
import appleImg from '../public/apple.jpg';
import Anthropic from '@anthropic-ai/sdk';

const BOT = 'bitiruv_uz_bot';
const PAY = { card: '9860 3501 4105 2687', owner: 'Qalandarov Nodir', tg: '@diplom_yoz' };

/* ---------- Katalog: narxlar server tomonida hisoblanadi ---------- */
const TYPES = {
  diplom:   { name: 'Diplom ishi', k: 1, defense: 1, secs: ['Kirish', '1.1. Nazariy asoslar', '1.2. Xorij tajribasi', '2.1. Obyekt tavsifi', '2.2. Tahlil va natijalar', "3.1. Takomillashtirish yo'llari", '3.2. Samaradorlikni baholash', 'Xulosa va takliflar', 'Foydalanilgan adabiyotlar'] },
  kurs:     { name: 'Kurs ishi', k: .5, defense: 1, secs: ['Kirish', '1.1. Nazariy asoslar', '1.2. Asosiy tushunchalar', '2.1. Amaliy tahlil', '2.2. Muammolar va yechimlar', 'Xulosa', 'Foydalanilgan adabiyotlar'] },
  taqdimot: { name: 'Taqdimot', k: .43, slides: 1, secs: [] },
  mustaqil: { name: 'Mustaqil ish', k: .3, secs: ['Kirish', 'Nazariy qism', 'Amaliy misollar', 'Xulosa', 'Foydalanilgan adabiyotlar'] },
  referat:  { name: 'Referat', k: .25, secs: ['Kirish', '1-savol yoritilishi', '2-savol yoritilishi', 'Xulosa', 'Foydalanilgan adabiyotlar'] },
  maqola:   { name: 'Ilmiy maqola', k: .4, secs: ['Annotatsiya (3 tilda)', 'Kirish', 'Tadqiqot metodlari', 'Natijalar', 'Muhokama', 'Xulosa', 'Adabiyotlar'] }
};
const PLANS = {
  tez: { name: 'Tezkor', ai: 'gemini', price: 35000 },
  pro: { name: 'Professional', ai: 'claude', price: 69000 },
  pre: { name: 'Premium', ai: 'openai', price: 119000 }
};
const ADDS = { slayd: { name: 'Taqdimot (slaydlar)', price: 25000 }, nutq: { name: 'Himoya nutqi', price: 15000 }, savol: { name: 'Komissiya savollari', price: 15000 } };
const REDO_MAX = 2;
const LANGS = { "O'zbek": "o'zbek tilida (lotin yozuvida)", 'Ўзбек (кирилл)': "o'zbek tilida, kirill yozuvida", Rus: 'rus tilida', Ingliz: 'ingliz tilida' };
const r1k = n => Math.round(n / 1000) * 1000;

function bill(o, pct = 0, free = false) {
  const t = TYPES[o.type], p = PLANS[o.plan];
  const base = Math.max(9000, r1k(p.price * t.k));
  const ad = (o.adds || []).filter(a => ADDS[a] && (t.slides ? a !== 'slayd' : (t.defense || a === 'slayd')));
  const adSum = ad.reduce((s, a) => s + ADDS[a].price, 0);
  const pack = t.defense && ad.length === 3 ? r1k(adSum * .2) : 0;
  const fr = free ? base : 0; // birinchi taqdimot bepul (faqat asosiy narx; qo'shimchalar pullik)
  const promo = pct ? r1k((base - fr + adSum - pack) * pct / 100) : 0;
  return { base, ad, adSum, pack, fr, promo, code: pct ? o.promo : undefined, total: base - fr + adSum - pack - promo };
}

/* ---------- Yordamchilar ---------- */
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const rnd = (n = 24) => { const a = crypto.getRandomValues(new Uint8Array(n)); return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, n); };
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = (n = 4) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => ABC[b % ABC.length]).join('');
const now = () => Date.now();
async function sha(s) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); }
async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg));
  return [...new Uint8Array(s)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const same = (a, b) => { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };
const kvGet = async (env, k) => (await env.DB.prepare('SELECT v FROM kv WHERE k=?').bind(k).first())?.v;
const kvDel = (env, k) => env.DB.prepare('DELETE FROM kv WHERE k=?').bind(k).run();
const fmtSom = n => Math.round(n).toLocaleString('ru-RU').replace(/[\s,]/g, ' ') + " so'm";
const who = u => u ? (u.tg_user ? '@' + u.tg_user : u.tg_name || 'mijoz') : 'mijoz';
const promoOf = (env, c) => c ? env.DB.prepare('SELECT * FROM promos WHERE code=? AND active=1 AND (until=0 OR until>?) AND (max_uses=0 OR used<max_uses)').bind(c, now()).first() : null;
const usePromo = (env, b) => { const c = JSON.parse(b || '{}').code; return c ? env.DB.prepare('UPDATE promos SET used=used+1 WHERE code=?').bind(c).run() : null; };
/* Birinchi taqdimot bepul: foydalanuvchi hali hech narsaga to'lamagan va bepul taqdimot olmagan bo'lsa */
const FREE_PLAN = 'tez';
const freeOk = async (env, uid) => !(await env.DB.prepare("SELECT 1 FROM orders WHERE user_id=? AND (paid_at IS NOT NULL OR code='FREE') LIMIT 1").bind(uid).first()) && !(await kvGet(env, 'free:' + uid));
const tday = (t = now()) => new Date(t + 5 * 3600000).toISOString().slice(0, 10); // Toshkent kuni (UTC+5)

/* Tashriflar voronkasi: a..b kunlari (Toshkent vaqti, YYYY-MM-DD) */
async function funnelOf(env, a, b) {
  const fn = {};
  for (let t = Date.parse(a); t <= Date.parse(b); t += 864e5) fn[new Date(t).toISOString().slice(0, 10)] = { v: 0, w: 0, l: 0, o: 0, p: 0 };
  for (const r of (await env.DB.prepare('SELECT day, ev, COUNT(*) n FROM hits WHERE day>=? AND day<=? GROUP BY day, ev').bind(a, b).all()).results) if (fn[r.day]) fn[r.day][r.ev] = r.n;
  const oday = c => `strftime('%Y-%m-%d', ${c} / 1000 + 18000, 'unixepoch')`;
  const t0 = Date.parse(a) - 5 * 3600000, t1 = Date.parse(b) + 19 * 3600000;
  for (const r of (await env.DB.prepare(`SELECT ${oday('created')} day, COUNT(*) n FROM orders WHERE created>=? AND created<? GROUP BY day`).bind(t0, t1).all()).results) if (fn[r.day]) fn[r.day].o = r.n;
  for (const r of (await env.DB.prepare(`SELECT ${oday('paid_at')} day, COUNT(*) n FROM orders WHERE paid_at>=? AND paid_at<? GROUP BY day`).bind(t0, t1).all()).results) if (fn[r.day]) fn[r.day].p = r.n;
  return Object.entries(fn).map(([day, x]) => ({ day, ...x }));
}
const kvSet = (env, k, v) => env.DB.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, String(v)).run();

/* ---------- Yangi o'zbek alifbosi (2026): Oʻ→Ö, Gʻ→Ğ, Sh→Ş, Ch→Ç, tutuq → ʼ (saytdagi bilan bir xil) ---------- */
const YA_EN = /w|th|ph|ck|ee|oo|igh|tch|sch|c(?!h)/, YA_EX = new Set('chatgpt english machine research fashion school share shop show chat check chrome chemistry technology publish publishing publishers british cash flash marketing branch church change chief chain chair choice chart cheap child chicago chinese china shell sheet short shield microsoft'.split(' '));
function yaWord(w) {
  const p = w.toLowerCase().replace(/[^a-z]/g, ''); if (YA_EX.has(p) || YA_EN.test(p)) return w;
  return w.replace(/([oOgG])['ʻ‘’`]/g, (m, c) => ({ o: 'ö', O: 'Ö', g: 'ğ', G: 'Ğ' })[c])
    .replace(/([sScC])([hH])/g, (m, a) => { const r = a.toLowerCase() === 's' ? 'ş' : 'ç'; return a === a.toUpperCase() ? r.toUpperCase() : r; })
    .replace(/([A-Za-zÖöĞğŞşÇç])['ʻ‘’`](?=[A-Za-zÖöĞğŞşÇç])/g, '$1ʼ');
}
function yaTok(t) {
  if (/^B[A-Z0-9]{7}$/.test(t) || /^[A-Z]{2,5}-[A-Z0-9]{4,}$/.test(t) || (/\d/.test(t) && /^[A-Z0-9-]+$/.test(t) && /[A-Z]/.test(t))) return t;
  return t.split('-').map(p => /\d/.test(p) ? p : yaWord(p)).join('-');
}
const YA_RE = /(https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+|@[\w.]+|\/\w+)|([A-Za-zÖöĞğŞşÇç0-9'ʻ‘’`]+(?:-[A-Za-zÖöĞğŞşÇç0-9'ʻ‘’`]+)*)/g;
function yangi(s) {
  if (s == null) return s; s = String(s); if (!/[oOgG]['ʻ‘’`]|[sScC][hH]|[A-Za-z]['ʻ‘’`][A-Za-z]/.test(s)) return s;
  return s.split('\n').map(l => {
    const en = l.match(/\b(the|and|of|for|with|from|by|an|is|are|at)\b/gi);
    if (en && en.length >= 2 && !/[oOgG]['ʻ‘’`]/.test(l)) return l;
    return l.replace(YA_RE, (m, u, t) => u ? u : yaTok(t));
  }).join('\n');
}
/* Bot xabari qabul qiluvchi tanlagan alifboda (users.alf; saytda Ö/Oʻ tugmasi bilan, standart — yangi) */
async function yaBody(env, b) {
  if (!b || !(b.text || b.caption || b.reply_markup?.inline_keyboard)) return b;
  if (b.chat_id != null) { const r = await env.DB.prepare('SELECT alf FROM users WHERE tg_id=?').bind(String(b.chat_id)).first().catch(() => null); if (r && r.alf === 0) return b; }
  const o = { ...b };
  if (o.text) o.text = yangi(o.text);
  if (o.caption) o.caption = yangi(o.caption);
  if (o.reply_markup?.inline_keyboard) o.reply_markup = { ...o.reply_markup, inline_keyboard: o.reply_markup.inline_keyboard.map(r => r.map(x => ({ ...x, text: yangi(x.text) }))) };
  return o;
}

/* ---------- Telegram ---------- */
async function tg(env, method, body) {
  try {
    body = await yaBody(env, body);
    const r = await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return await r.json().catch(() => ({}));
  } catch (e) { return { ok: false, description: String(e.message || e) }; }
}
const hookSecret = env => sha('hook:' + env.TG_TOKEN).then(h => h.slice(0, 40));
async function ensureHook(env, origin) {
  if ((await kvGet(env, 'hook')) === origin + '#4') return;
  const r = await tg(env, 'setWebhook', { url: origin + '/api/tg/hook', secret_token: await hookSecret(env), allowed_updates: ['message', 'callback_query'] });
  /* Bot menyusidagi tugma saytni Telegram ichida ilova (Mini App) qilib ochadi */
  const mb = await tg(env, 'setChatMenuButton', { menu_button: { type: 'web_app', text: 'Ilova', web_app: { url: origin } } });
  const cm = await tg(env, 'setMyCommands', { commands: [{ command: 'start', description: 'Boshlash' }, { command: 'buyurtmalarim', description: 'Buyurtmalarim holati' }, { command: 'stop', description: "Yangilik xabarlarini o'chirish" }] });
  if (r.ok && mb.ok && cm.ok) { await kvSet(env, 'hook', origin + '#4'); await kvSet(env, 'origin', origin); }
}
/* Admin Telegram'iga xabar (admin paneldagi «Telegramni ulash» orqali bog'langan chat) */
async function notifyAdmin(env, text, extra = {}) {
  const c = await kvGet(env, 'adminChat');
  if (c && env.TG_TOKEN) return tg(env, 'sendMessage', { chat_id: c, text, ...extra }).catch(() => null);
}
/* To'lovni tasdiqlash: chek (bot tugmasi) yoki admin panel orqali */
async function approve(env, id, how) {
  const r = await env.DB.prepare("UPDATE orders SET status='writing', paid_at=?, code=COALESCE(code,?), lock_until=0 WHERE id=? AND status='new'").bind(now(), how, id).run();
  if (!r.meta.changes) return false;
  const o = await env.DB.prepare('SELECT o.topic, o.bill, u.tg_id FROM orders o JOIN users u ON u.id=o.user_id WHERE o.id=?').bind(id).first();
  await usePromo(env, o?.bill);
  const origin = (await kvGet(env, 'origin')) || '';
  if (o && env.TG_TOKEN) await tg(env, 'sendMessage', { chat_id: o.tg_id, text: `✅ To'lov tasdiqlandi! «${o.topic.slice(0, 80)}» yozilmoqda.\n\nTayyor bo'lganda shu yerga xabar keladi.`, reply_markup: { inline_keyboard: [[{ text: "📂 Jarayonni ko'rish", url: origin + '/?o=' + id }]] } });
  return true;
}
async function onReceipt(env, m, tgId, chat) {
  const say = text => tg(env, 'sendMessage', { chat_id: chat, text });
  const u = await env.DB.prepare('SELECT * FROM users WHERE tg_id=?').bind(tgId).first();
  const aw = await kvGet(env, 'await:' + tgId);
  let o = aw ? await env.DB.prepare("SELECT * FROM orders WHERE id=? AND status='new'").bind(aw).first() : null;
  if (!o && u) o = await env.DB.prepare("SELECT * FROM orders WHERE user_id=? AND status='new' ORDER BY created DESC LIMIT 1").bind(u.id).first();
  if (!o) { await say("To'lanmagan buyurtma topilmadi. Avval saytda buyurtma bering, so'ng to'lov sahifasida «Chekni botga yuborish» tugmasini bosing."); return new Response('ok'); }
  const admin = await kvGet(env, 'adminChat');
  const cap = `🧾 Yangi chek\nBuyurtma: ${o.id}\n${TYPES[o.type]?.name || o.type} · ${PLANS[o.plan]?.name || o.plan}\n«${o.topic.slice(0, 150)}»\nSumma: ${fmtSom(o.price)}\nMijoz: ${who(u || { tg_user: m.from.username, tg_name: m.from.first_name })}`;
  const kb = { inline_keyboard: [[{ text: '✅ Tasdiqlash', callback_data: 'ok:' + o.id }, { text: '❌ Rad etish', callback_data: 'no:' + o.id }]] };
  const r = !admin ? {} : m.photo ? await tg(env, 'sendPhoto', { chat_id: admin, photo: m.photo[m.photo.length - 1].file_id, caption: cap, reply_markup: kb })
    : await tg(env, 'sendDocument', { chat_id: admin, document: m.document.file_id, caption: cap, reply_markup: kb });
  if (!r.ok) { await say(`Chekni ${PAY.tg} ga yuboring — u to'lovni tasdiqlaydi.`); return new Response('ok'); }
  await env.DB.prepare('UPDATE orders SET receipt_at=? WHERE id=?').bind(now(), o.id).run();
  await kvDel(env, 'await:' + tgId);
  await say(`✅ Chek qabul qilindi (buyurtma ${o.id}).\n\nTekshirilgach (odatda 5–30 daqiqa) yozish avtomatik boshlanadi va shu yerga xabar keladi.`);
  return new Response('ok');
}
/* ---------- Sharhlar: mijoz faylni yuklab olgach bot 1–5 yulduz baho va qisqa fikr so'raydi ---------- */
async function askReview(env, oid, uid, delay = 0) {
  if (!env.TG_TOKEN) return;
  const o = await env.DB.prepare("SELECT o.id, o.topic, o.type, u.tg_id, u.blocked FROM orders o JOIN users u ON u.id=o.user_id WHERE o.id=? AND o.user_id=? AND o.status='done'").bind(oid, uid).first();
  if (!o || o.blocked || /^test/.test(o.tg_id)) return;
  const r = await env.DB.prepare('INSERT OR IGNORE INTO reviews(order_id,user_id,asked) VALUES(?,?,?)').bind(oid, uid, now()).run();
  if (!r.meta.changes) return; // har buyurtma uchun bir marta so'raladi
  if (delay) await new Promise(z => setTimeout(z, delay));
  const j = await tg(env, 'sendMessage', { chat_id: o.tg_id, text: `🙏 «${o.topic.slice(0, 80)}» — ${(TYPES[o.type]?.name || 'ish').toLowerCase()} sizga yoqdimi?\n\nIltimos, baholang — fikringiz xizmatni yaxshilashga yordam beradi.`,
    reply_markup: { inline_keyboard: [[1, 2, 3, 4, 5].map(n => ({ text: n + ' ⭐', callback_data: `rv:${oid}:${n}` }))] } });
  if (j.error_code === 403) await env.DB.prepare('UPDATE users SET blocked=1 WHERE tg_id=?').bind(o.tg_id).run();
}
async function onReview(env, q, id, n) {
  const tgId = String(q.from.id);
  const r = await env.DB.prepare('SELECT r.stars, o.topic, o.type, u.tg_id, u.tg_name, u.tg_user FROM reviews r JOIN orders o ON o.id=r.order_id JOIN users u ON u.id=r.user_id WHERE r.order_id=?').bind(id).first();
  if (!r || r.tg_id !== tgId || !(n >= 1 && n <= 5)) { await tg(env, 'answerCallbackQuery', { callback_query_id: q.id, text: 'Topilmadi' }); return new Response('ok'); }
  await env.DB.prepare('UPDATE reviews SET stars=?, created=? WHERE order_id=?').bind(n, now(), id).run();
  await kvSet(env, 'rvtxt:' + tgId, id + '.' + (now() + 864e5));
  if (q.message) await tg(env, 'editMessageText', { chat_id: q.message.chat.id, message_id: q.message.message_id,
    text: `${'⭐'.repeat(n)} — rahmat, bahoingiz qabul qilindi!\n\n✍️ Endi bir-ikki jumla bilan fikringizni shu yerga yozib yuboring (ixtiyoriy).` +
      (n <= 3 ? `\n\nNimadir yoqmagan bo'lsa — kabinetdagi «Qayta yozish» tugmasidan foydalaning yoki ${PAY.tg} ga yozing, albatta yordam beramiz.` : '') });
  await tg(env, 'answerCallbackQuery', { callback_query_id: q.id, text: 'Rahmat!' });
  await notifyAdmin(env, `${'⭐'.repeat(n)} Yangi baho: ${n}/5\n${TYPES[r.type]?.name || ''}: «${r.topic.slice(0, 80)}»\nMijoz: ${who(r)} · ${id}`);
  return new Response('ok');
}
async function onCallback(env, q) {
  { const [a, id, n] = String(q.data || '').split(':'); if (a === 'rv') return onReview(env, q, id, +n); }
  const admin = await kvGet(env, 'adminChat'), [a, id] = String(q.data || '').split(':');
  let note = "Ruxsat yo'q";
  if (admin && String(q.from.id) === admin) {
    if (a === 'ok') note = await approve(env, id, 'CHEK') ? '✅ Tasdiqlandi — yozish boshlandi' : "Bu buyurtma allaqachon ko'rib chiqilgan";
    else if (a === 'no') {
      const r = await env.DB.prepare("UPDATE orders SET receipt_at=NULL WHERE id=? AND status='new'").bind(id).run();
      if (r.meta.changes) {
        const o = await env.DB.prepare('SELECT o.topic, u.tg_id FROM orders o JOIN users u ON u.id=o.user_id WHERE o.id=?').bind(id).first();
        if (o) await tg(env, 'sendMessage', { chat_id: o.tg_id, text: `❌ «${o.topic.slice(0, 80)}» buyurtmasi uchun chek tasdiqlanmadi.\n\nSumma va kartani tekshiring yoki ${PAY.tg} ga yozing.` });
        note = '❌ Rad etildi — mijozga xabar yuborildi';
      } else note = "Bu buyurtma allaqachon ko'rib chiqilgan";
    }
    if (q.message) await tg(env, 'editMessageCaption', { chat_id: q.message.chat.id, message_id: q.message.message_id, caption: (q.message.caption || '') + '\n\n' + note });
  }
  await tg(env, 'answerCallbackQuery', { callback_query_id: q.id, text: note });
  return new Response('ok');
}
async function onTelegram(req, env, u) {
  if (req.headers.get('x-telegram-bot-api-secret-token') !== await hookSecret(env)) return new Response('no', { status: 403 });
  if (u.callback_query) return onCallback(env, u.callback_query);
  const m = u.message;
  if (!m || !m.from) return new Response('ok');
  const tgId = String(m.from.id);
  if (m.voice || m.audio || m.video_note) return onVoice(env, m, tgId, m.chat.id);
  if (m.photo || m.document) return onReceipt(env, m, tgId, m.chat.id);
  if (!m.text) return new Response('ok');
  const origin = (await kvGet(env, 'origin')) || '';
  const from = m.from, chat = m.chat.id, name = [from.first_name, from.last_name].filter(Boolean).join(' ');
  const go = { inline_keyboard: [[{ text: '🌐 Saytga qaytish', url: origin || 'https://t.me/' + BOT }]] };
  const lt = (m.text.match(/^\/start\s+login_([A-Za-z0-9_-]{10,64})/) || [])[1];
  if (lt) {
    const row = await env.DB.prepare('SELECT exp FROM logins WHERE token=?').bind(lt).first();
    if (!row || row.exp < now()) { await tg(env, 'sendMessage', { chat_id: chat, text: "⏳ Kirish havolasi eskirgan. Saytda «Telegram orqali kirish» tugmasini qayta bosing." }); return new Response('ok'); }
    await env.DB.prepare('INSERT INTO users(tg_id,tg_name,tg_user,created,last_seen,site) VALUES(?,?,?,?,?,1) ON CONFLICT(tg_id) DO UPDATE SET tg_name=excluded.tg_name, tg_user=excluded.tg_user, last_seen=excluded.last_seen, site=1')
      .bind(String(from.id), name, from.username || '', now(), now()).run();
    const user = await env.DB.prepare('SELECT id FROM users WHERE tg_id=?').bind(String(from.id)).first();
    await env.DB.prepare('UPDATE logins SET user_id=? WHERE token=?').bind(user.id, lt).run();
    await tg(env, 'sendMessage', { chat_id: chat, text: `✅ ${name || 'Xush kelibsiz'}, saytga kirdingiz!\n\nSaytga qayting — kabinetingiz ochildi. Ishingiz tayyor bo'lganda shu yerga xabar keladi.`, reply_markup: go });
    return new Response('ok');
  }
  const at = (m.text.match(/^\/start\s+admin_([A-Za-z0-9_-]{10,64})/) || [])[1];
  const ac = (m.text.trim().toUpperCase().match(/^ADM-[A-Z0-9]{6}$/) || [])[0];
  if (at || ac) {
    const [tok, exp, cd] = String((await kvGet(env, 'adminLink')) || '').split('.');
    if (tok && (at ? same(tok, at) : same(cd || '', ac)) && +exp > now()) {
      await kvSet(env, 'adminChat', String(chat)); await kvDel(env, 'adminLink');
      await tg(env, 'sendMessage', { chat_id: chat, text: "✅ Admin xabarlari shu chatga ulandi.\n\nEndi yangi buyurtmalar, to'lov cheklari (tasdiqlash tugmalari bilan), tayyor ishlar va xatolar haqida shu yerga xabar keladi." });
    } else await tg(env, 'sendMessage', { chat_id: chat, text: "⏳ Ulash havolasi eskirgan. Admin panelda «Telegramni ulash» ni qayta bosing." });
    return new Response('ok');
  }
  if (/^\/(start|stop)/.test(m.text))
    await env.DB.prepare('INSERT INTO users(tg_id,tg_name,tg_user,created,last_seen,site) VALUES(?,?,?,?,?,0) ON CONFLICT(tg_id) DO UPDATE SET tg_name=excluded.tg_name, tg_user=excluded.tg_user, last_seen=excluded.last_seen, blocked=0')
      .bind(tgId, name, from.username || '', now(), now()).run();
  const pm = m.text.match(/^\/start\s+pay(?:_(B[A-Z0-9]{7}))?\s*$/);
  if (pm) {
    if (!pm[1]) await new Promise(z => setTimeout(z, 1500)); // sayt buyurtmani fonda yaratayotgan bo'lishi mumkin
    const pid = pm[1] || (await env.DB.prepare("SELECT o.id FROM orders o JOIN users u ON u.id=o.user_id WHERE u.tg_id=? AND o.status='new' ORDER BY o.created DESC LIMIT 1").bind(tgId).first())?.id;
    if (!pid) { await tg(env, 'sendMessage', { chat_id: chat, text: "To'lanmagan buyurtmangiz topilmadi.\n\nSaytga qaysi Telegram hisob bilan kirgan bo'lsangiz, chekni o'sha hisobdan yuboring. Yoki saytdagi «Chekni botga yuborish» tugmasini qayta bosing.", reply_markup: go }); return new Response('ok'); }
    const o = await env.DB.prepare('SELECT id, topic, price, status FROM orders WHERE id=?').bind(pid).first();
    if (!o || o.status !== 'new') { await tg(env, 'sendMessage', { chat_id: chat, text: o ? `Buyurtma ${pid} to'lov kutmayapti — holatini saytdagi kabinetda ko'ring.` : 'Buyurtma topilmadi.', reply_markup: go }); return new Response('ok'); }
    await kvSet(env, 'await:' + tgId, pid);
    await tg(env, 'sendMessage', { chat_id: chat, text: `💳 Buyurtma ${o.id}\n«${o.topic.slice(0, 100)}»\nSumma: ${fmtSom(o.price)}\n\n1) Shu kartaga o'tkazing:\n${PAY.card}\n${PAY.owner}\n\n2) To'lov chekini (skrinshot) shu chatga rasm qilib yuboring.\n\nTekshirilgach yozish avtomatik boshlanadi.` });
    return new Response('ok');
  }
  if (/^\/(buyurtmalarim|orders)\b/.test(m.text)) {
    const list = (await env.DB.prepare("SELECT o.id, o.topic, o.status, o.step, o.outline, o.price, o.receipt_at FROM orders o JOIN users u ON u.id=o.user_id WHERE u.tg_id=? AND o.status!='cancelled' ORDER BY o.created DESC LIMIT 5").bind(tgId).all()).results;
    if (!list.length) { await tg(env, 'sendMessage', { chat_id: chat, text: "Sizda hali buyurtma yo'q.\n\nSaytda ish turini tanlab buyurtma bering — tayyor bo'lganda shu yerga xabar keladi.", reply_markup: go }); return new Response('ok'); }
    const st = o => o.status === 'done' ? '✅ Tayyor' : o.status === 'writing' ? `✍️ Yozilmoqda ${o.step}/${JSON.parse(o.outline || '[]').length}` : o.status === 'paused' ? "⏸ To'xtatilgan" : o.receipt_at ? '🧾 Chek tekshirilmoqda' : `💳 To'lov kutilmoqda (${fmtSom(o.price)})`;
    await tg(env, 'sendMessage', { chat_id: chat, text: '📂 Buyurtmalaringiz:\n\n' + list.map((o, i) => `${i + 1}. «${o.topic.slice(0, 70)}»\n${st(o)} · ${o.id}`).join('\n\n'),
      reply_markup: origin ? { inline_keyboard: list.slice(0, 5).map((o, i) => [{ text: `${i + 1}. ${o.status === 'done' ? 'Yuklab olish' : o.status === 'new' ? "To'lash" : "Ko'rish"} — ${o.topic.slice(0, 28)}`, url: origin + '/?o=' + o.id }]) } : undefined });
    return new Response('ok');
  }
  if (/^\/stop/.test(m.text)) {
    await env.DB.prepare('UPDATE users SET nomail=1 WHERE tg_id=?').bind(tgId).run();
    await tg(env, 'sendMessage', { chat_id: chat, text: "🔕 Yangiliklar va chegirmalar haqidagi xabarlar o'chirildi. Buyurtmangiz haqidagi xabarlar kelaveradi.\n\nQayta yoqish: /start" });
    return new Response('ok');
  }
  if (!m.text.startsWith('/')) {
    const rv = await kvGet(env, 'rvtxt:' + tgId);
    if (rv) {
      const [rid, exp] = rv.split('.'); await kvDel(env, 'rvtxt:' + tgId);
      if (+exp > now()) {
        const txt = m.text.trim().slice(0, 600);
        await env.DB.prepare('UPDATE reviews SET text=? WHERE order_id=?').bind(txt, rid).run();
        const r = await env.DB.prepare('SELECT r.stars, o.topic FROM reviews r JOIN orders o ON o.id=r.order_id WHERE r.order_id=?').bind(rid).first();
        await tg(env, 'sendMessage', { chat_id: chat, text: '✅ Rahmat! Fikringiz qabul qilindi.', reply_markup: go });
        await notifyAdmin(env, `💬 Yangi sharh (${r?.stars || '?'}/5) · ${rid}\n«${(r?.topic || '').slice(0, 60)}»\n\n${txt}\n\nMijoz: ${who({ tg_user: from.username, tg_name: name })}\nSaytda ko'rsatish: admin panel → Sharhlar`);
        return new Response('ok');
      }
    }
  }
  if (/^\/start/.test(m.text)) {
    await env.DB.prepare('UPDATE users SET nomail=0 WHERE tg_id=?').bind(tgId).run();
    await tg(env, 'sendMessage', { chat_id: chat, text: "Assalomu alaykum! 👋\n\nBitiruv — diplom, kurs ishi, referat va taqdimotlarni AI yordamida tayyorlaymiz.\n\n• Saytda «Telegram orqali kirish» ni bossangiz, shu bot orqali kabinetga kirasiz.\n• Ishingiz tayyor bo'lganda shu yerga xabar keladi.\n• 🎙 Ovozli xabar yuboring — masalan «Kurs ishi kerak, mavzusi …, 30 bet» — buyurtmani o'zim to'ldiraman.\n• /buyurtmalarim — buyurtmalaringiz holati.\n\n📱 Pastdagi «Ilova» tugmasi orqali saytni Telegram'dan chiqmasdan ochishingiz mumkin.", reply_markup: origin ? { inline_keyboard: [[{ text: '📱 Ilovani ochish', web_app: { url: origin } }], [{ text: '🌐 Saytni brauzerda ochish', url: origin }]] } : go });
  } else if (await kvGet(env, 'await:' + tgId)) await tg(env, 'sendMessage', { chat_id: chat, text: "To'lov chekini rasm (skrinshot) yoki fayl ko'rinishida yuboring." });
  return new Response('ok');
}

/* ---------- Kirish (sessiya) ---------- */
async function userOf(req, env) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!t) return null;
  return env.DB.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.exp>?').bind(t, now()).first();
}
async function adminOk(req, env) {
  const t = req.headers.get('x-admin') || '', [exp, sig] = t.split('.');
  if (!env.ADMIN_PASS || !exp || !sig || +exp < now()) return false;
  return same(sig, await hmac(env.ADMIN_PASS, 'admin:' + exp));
}

/* ---------- AI ---------- */
const SYS = l => `Sen tajribali akademik yozuvchisan. Matnni ${l} yoz. Ilmiy uslubda, ravon va mazmunli yoz. Markdown belgilarini (*, **, #) ishlatma — faqat quyidagi belgilar ruxsat: kichik sarlavha qatori boshida "## ", jadval qatorlari "|" bilan. Kirish so'zlari, izohlar va o'zingdan gaplar qo'shma — faqat so'ralgan matn.`;
const GEM = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite'];
async function ai(env, plan, sys, prompt, maxTok = 8192) {
  const prov = PLANS[plan].ai, errs = [];
  for (let i = 0; i < 6; i++) {
    try {
      if (prov === 'gemini') {
        const m = GEM[i % GEM.length], noThink = (await kvGet(env, 'nothink')) === '1';
        const body = { systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: maxTok, ...(noThink ? {} : { thinkingConfig: { thinkingBudget: 1024 } }) } };
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY }, body: JSON.stringify(body), signal: AbortSignal.timeout(170000) });
        const j = await r.json().catch(() => ({}));
        if (r.status === 400 && /thinking/i.test(j.error?.message || '')) { await kvSet(env, 'nothink', '1'); i--; continue; }
        const text = (j.candidates?.[0]?.content?.parts || []).map(x => x.text || '').join('').trim();
        if (r.ok && text) { const u = j.usageMetadata || {}; return { text, cost: ((u.promptTokenCount || 0) * .3 + ((u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0)) * 2.5) / 1e6 }; }
        errs.push(`${m} ${r.status} ${(j.error?.message || 'bo\'sh javob').slice(0, 90)}`);
        if (r.status === 401 || r.status === 403) break;
      } else if (prov === 'claude') {
        /* Claude Opus 5.5 (Professional tarifi): oqim (stream) bilan — uzun bo'limlarda vaqt tugab qolmaydi */
        const fb = (await kvGet(env, 'claudeNoFb')) !== '1';
        try {
          const msg = await new Anthropic({ apiKey: env.CLAUDE_KEY, maxRetries: 0, timeout: 230000 }).beta.messages.stream({
            model: env.CLAUDE_MODEL || 'claude-opus-5-5', max_tokens: 32000,
            thinking: { type: 'adaptive' }, output_config: { effort: 'medium' },
            ...(fb ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
            system: sys, messages: [{ role: 'user', content: prompt }]
          }).finalMessage();
          const text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('').trim();
          if (msg.stop_reason === 'refusal') errs.push(`claude rad etdi (${msg.stop_details?.category || 'xavfsizlik'})`);
          else if (text) return { text, cost: ((msg.usage?.input_tokens || 0) * 4 + (msg.usage?.output_tokens || 0) * 20) / 1e6 };
          else errs.push("claude bo'sh javob");
        } catch (e) {
          errs.push(`claude ${e.status || ''} ${String(e.message || e).slice(0, 90)}`);
          if (e.status === 400 && fb && /fallback|beta/i.test(String(e.message))) { await kvSet(env, 'claudeNoFb', '1'); i--; continue; }
          if (e.status === 401 || e.status === 403) break;
        }
      } else {
        /* ChatGPT (Premium tarifi). Model nomi: OPENAI_MODEL o'zgaruvchisi, bo'lmasa avtomatik topiladi */
        const model = env.OPENAI_MODEL || (await kvGet(env, 'oaiModel')) || 'gpt-6.2-sol';
        const r = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.OPENAI_KEY }, body: JSON.stringify({ model, messages: [{ role: 'system', content: sys }, { role: 'user', content: prompt }] }), signal: AbortSignal.timeout(230000) });
        const j = await r.json().catch(() => ({}));
        const text = (j.choices?.[0]?.message?.content || '').trim();
        if (r.ok && text) return { text, cost: ((j.usage?.prompt_tokens || 0) * 2 + (j.usage?.completion_tokens || 0) * 10) / 1e6 };
        errs.push(`openai ${model} ${r.status} ${(j.error?.message || '').slice(0, 90)}`);
        if (r.status === 401 || r.status === 403) break;
        if (!env.OPENAI_MODEL && (r.status === 404 || j.error?.code === 'model_not_found')) {
          const ids = ((await (await fetch('https://api.openai.com/v1/models', { headers: { authorization: 'Bearer ' + env.OPENAI_KEY } })).json().catch(() => ({}))).data || []).map(x => x.id);
          const pick = [/^gpt-6\.\d+-sol$/, /^gpt-6(\.\d+)?-sol/, /^gpt-6(\.\d+)?$/, /^gpt-5(\.\d+)?$/].map(re => ids.filter(x => re.test(x)).sort().reverse()[0]).find(Boolean);
          if (pick && pick !== model) { await kvSet(env, 'oaiModel', pick); i--; continue; }
        }
      }
    } catch (e) { errs.push(String(e.message || e).slice(0, 90)); }
    await new Promise(z => setTimeout(z, 1500 * (i + 1)));
  }
  throw new Error(errs.slice(-3).join(' | ') || 'AI javob bermadi');
}
/* ---------- Rasm va ovozni tushunish (Gemini multimodal) ---------- */
const b64 = buf => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
async function gemJSON(env, mime, data, prompt) {
  if (!env.GEMINI_KEY) throw new Error('AI ulanmagan');
  const errs = [];
  for (let i = 0; i < 4; i++) {
    const m = GEM[i % GEM.length];
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mime, data } }, { text: prompt }] }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8192, temperature: 0.1 } }), signal: AbortSignal.timeout(60000) });
      const j = await r.json().catch(() => ({}));
      const t = (j.candidates?.[0]?.content?.parts || []).map(x => x.text || '').join('').trim();
      if (r.ok && t) return JSON.parse(t.replace(/^```(json)?|```$/g, '').trim());
      errs.push(`${m} ${r.status} ${(j.error?.message || '').slice(0, 80)}`);
      if (r.status === 401 || r.status === 403) break;
    } catch (e) { errs.push(String(e.message || e).slice(0, 80)); }
    await new Promise(z => setTimeout(z, 800 * (i + 1)));
  }
  throw new Error(errs.slice(-2).join(' | ') || "AI javob bermadi");
}
/* Kunlik cheklov (IP yoki Telegram ID bo'yicha) — bepul vositalarni suiiste'mol qilmaslik uchun */
async function limitOk(env, key, max) {
  const k = `lim:${tday()}:${key}`, n = +(await kvGet(env, k) || 0);
  if (n >= max) return false;
  await kvSet(env, k, n + 1); return true;
}
const REQ_PROMPT = `Rasmda universitet/kafedraning kurs ishi, diplom ishi, referat yoki maqolani rasmiylashtirish talablari (uslubiy ko'rsatma) bor. Uni diqqat bilan o'qi (o'zbek, rus yoki ingliz tilida bo'lishi mumkin) va FAQAT JSON qaytar. Rasmda aniq yozilmagan maydonni qo'shma (taxmin qilma).
Maydonlar:
"font": shrift nomi (masalan "Times New Roman"),
"size": shrift o'lchami pt, son,
"ln": qatorlar oralig'i (interval), son (1, 1.15, 1.5, 2),
"ind": xatboshi (abzats) sm, son,
"al": "Ikki tomonga" yoki "Chapga",
"L","R","T","B": chap, o'ng, yuqori, pastki hoshiya sm, son,
"num": sahifa raqami joyi — "Pastda o'rtada", "Pastda o'ngda" yoki "Tepada o'ngda",
"pages": hajmi (bet), son — oraliq bo'lsa eng kattasi,
"refs": adabiyotlar soni (kamida), son,
"cit": iqtiboslar soni, son,
"st": havola uslubi — "kv" ([1] kvadrat qavs, GOST), "apa" (APA, muallif-yil) yoki "sn" (sahifa ostida snoska),
"yr": manbalar yili — "So'nggi 5 yil" yoki "So'nggi 10 yil",
"otm": OTM nomi, "kaf": kafedra nomi,
"found": rasmdan topilgan talablar ro'yxati, har biri qisqa o'zbekcha jumla (eng ko'pi 12 ta),
"ok": rasmda rasmiylashtirish talablari bormi — true yoki false.`;
const VOICE_PROMPT = t => `Bu — talabaning Telegram botga yuborgan ovozli xabari. U ilmiy ish buyurtma qilmoqchi. Gapini tushun (o'zbek, rus yoki aralash bo'lishi mumkin) va FAQAT JSON qaytar. Aytilmagan maydonni qo'shma.
"text": aytilgan gapning to'liq matni (o'zbek lotinida),
"ty": ish turi — ${Object.entries(TYPES).map(([k, v]) => `"${k}" (${v.name})`).join(', ')},
"mavzu": ishning mavzusi — akademik uslubda, to'liq va to'g'ri yozilgan (bosh harf bilan, oxirida nuqtasiz),
"fan": fan yoki yo'nalish,
"bet": hajmi (bet yoki slayd soni), son,
"til": ish tili — "O'zbek", "Rus" yoki "Ingliz",
"muddat": qachongacha kerakligi, qisqa (masalan "juma kuni", "3 kunda"),
"otm": universitet nomi, "stu": talabaning ismi-familiyasi, "rah": ilmiy rahbar,
"ok": bu haqiqatan ish buyurtmasimi — true yoki false.
Bugungi sana: ${t}.`;
async function onVoice(env, m, tgId, chat) {
  const v = m.voice || m.audio || m.video_note;
  const say = (text, extra = {}) => tg(env, 'sendMessage', { chat_id: chat, text, ...extra });
  if ((v.duration || 0) > 180) { await say("🎙 Ovozli xabar 3 daqiqadan oshmasin — qisqaroq qilib qayta yuboring."); return new Response('ok'); }
  if (!(await limitOk(env, 'v' + tgId, 15))) { await say("Bugun ovozli buyurtmalar soni tugadi. Ertaga urinib ko'ring yoki saytda yozib buyurtma bering."); return new Response('ok'); }
  await tg(env, 'sendChatAction', { chat_id: chat, action: 'typing' });
  let d;
  try {
    const f = await tg(env, 'getFile', { file_id: v.file_id });
    if (!f.ok) throw new Error('fayl olinmadi');
    const r = await fetch(`https://api.telegram.org/file/bot${env.TG_TOKEN}/${f.result.file_path}`);
    const buf = await r.arrayBuffer();
    const mime = m.video_note ? 'video/mp4' : (v.mime_type || 'audio/ogg');
    d = await gemJSON(env, mime, b64(buf), VOICE_PROMPT(tday()));
  } catch (e) {
    await say("😔 Ovozni tushuna olmadim. Iltimos, qayta yuboring yoki saytda yozib buyurtma bering.");
    await notifyAdmin(env, `⚠️ Ovozli buyurtma xatosi: ${String(e.message || e).slice(0, 200)}`);
    return new Response('ok');
  }
  const ty = TYPES[d.ty] ? d.ty : null;
  if (!d.ok || !d.mavzu) {
    await say(`🎙 Eshitdim: «${String(d.text || '').slice(0, 300)}»\n\nLekin buyurtmani tushunmadim. Shunday ayting: «Kurs ishi kerak, iqtisodiyotdan, mavzusi …, 30 bet, o'zbek tilida».`);
    return new Response('ok');
  }
  const dr = { ty: ty || 'kurs', mavzu: String(d.mavzu).slice(0, 300), bet: +d.bet || 0, til: ['Rus', 'Ingliz'].includes(d.til) ? d.til : "O'zbek",
    fan: String(d.fan || '').slice(0, 80), muddat: String(d.muddat || '').slice(0, 60), otm: String(d.otm || '').slice(0, 120), stu: String(d.stu || '').slice(0, 80), rah: String(d.rah || '').slice(0, 80) };
  const tok = rnd(16);
  await kvSet(env, 'draft:' + tok, JSON.stringify({ ...dr, exp: now() + 7 * 864e5 }));
  const origin = (await kvGet(env, 'origin')) || '';
  const L = [`📘 Turi: ${TYPES[dr.ty].name}`, dr.fan && `📚 Fan: ${dr.fan}`, `📝 Mavzu: ${dr.mavzu}`, dr.bet && `📄 Hajmi: ~${dr.bet} ${TYPES[dr.ty].slides ? 'slayd' : 'bet'}`,
    `🌐 Til: ${dr.til}`, dr.muddat && `⏰ Muddat: ${dr.muddat}`, dr.otm && `🏛 OTM: ${dr.otm}`, dr.stu && `👤 Talaba: ${dr.stu}`].filter(Boolean);
  const link = origin + '/?d=' + tok;
  await say(`🎙 Tushundim! Buyurtmangiz:\n\n${L.join('\n')}\n\nPastdagi tugmani bosing — buyurtma shu ma'lumotlar bilan ochiladi, u yerda tekshirib, o'zgartirishingiz mumkin. Noto'g'ri bo'lsa — qayta ovozli xabar yuboring.`,
    origin ? { reply_markup: { inline_keyboard: [[{ text: '✅ Buyurtmani ochish', web_app: { url: link } }], [{ text: '🌐 Brauzerda ochish', url: link }]] } } : {});
  await notifyAdmin(env, `🎙 Ovozli buyurtma qoralamasi\n${TYPES[dr.ty].name}: «${dr.mavzu.slice(0, 100)}»\nMijoz: ${who({ tg_user: m.from.username, tg_name: m.from.first_name })}`);
  return new Response('ok');
}
const planOn = (env, p) => ({ gemini: !!env.GEMINI_KEY, claude: !!env.CLAUDE_KEY, openai: !!env.OPENAI_KEY })[PLANS[p].ai];

/* ---------- Reja va bo'limlarni yozish ---------- */
function outlineOf(o) {
  const t = TYPES[o.type], out = t.secs.map(s => ({ t: s, k: /adabiyot/i.test(s) ? 'refs' : 'sec' }));
  if (t.slides) out.push({ t: 'Slaydlar', k: 'slides' });
  for (const a of bill(o).ad) out.push({ t: a === 'slayd' ? 'Himoya taqdimoti' : a === 'nutq' ? (t.slides ? 'Nutq matni' : 'Himoya nutqi matni') : 'Komissiya savollari', k: a });
  return out;
}
function promptOf(o, i, parts) {
  const P = o.params || {}, t = TYPES[o.type], ol = o.outline, it = ol[i];
  const secs = ol.filter(x => x.k === 'sec' || x.k === 'refs'), nSec = Math.max(1, secs.filter(x => x.k === 'sec').length);
  const src = P.src || {}, nSrc = +src.n || 20, cit = +src.cit || 0;
  const head = `Mavzu: «${o.topic}». Ish turi: ${t.name}.${P.tit?.otm ? ' OTM: ' + P.tit.otm + '.' : ''}\nReja: ${secs.map(x => x.t).join('; ')}.\n`;
  const cs = src.st === 'apa' ? '(Muallif, yil)' : src.st === 'izoh' ? 'iqtibosdan keyin [izoh: Muallif. Asar nomi, yil, bet]' : '[raqam] — masalan [3]';
  if (it.k === 'sec') {
    const words = Math.round((+o.pages || 10) * 260 / nSec);
    const c = Math.round(cit / nSec);
    const tbl = (o.type === 'diplom' || o.type === 'kurs') && /^2\./.test(it.t) ? "\nBo'limda 1 ta jadval ber (qatorlari '|' bilan, birinchi qator — ustun nomlari) va jadvaldan keyin uni izohla." : '';
    return head + `\nHozir faqat «${it.t}» bo'limining matnini yoz (sarlavhasini takrorlama). Hajmi: taxminan ${words} so'z, xatboshilarga ajratilgan (orasida bo'sh qator).` +
      (c ? `\nBo'limda ${c} ta iqtibos keltir: olim yoki manba fikrini «...» qo'shtirnoqda ber va havolani ${cs} ko'rinishida qo'y; manba raqamlari 1–${nSrc} oralig'ida.` : '') + tbl +
      (it.t === 'Kirish' && o.type !== 'maqola' ? "\nKirishda: mavzuning dolzarbligi, maqsad, vazifalar, obyekt va predmet, ilmiy yangilik, amaliy ahamiyat bo'lsin." : '') +
      (/annotatsiya/i.test(it.t) ? "\nAnnotatsiyani o'zbek, rus va ingliz tillarida ber, har biridan keyin kalit so'zlar." : '');
  }
  if (it.k === 'refs') return head + `\n${nSrc} ta manbadan iborat foydalanilgan adabiyotlar ro'yxatini yoz. Talablar: ${src.yr || "so'nggi 10 yil"}; tili: ${src.lang || "aralash"}. Avval O'zbekiston qonunlari va Prezident farmonlari (mavzuga mos bo'lsa), keyin kitoblar, maqolalar, internet saytlar. Har bir manba yangi qatorda, raqam bilan: «1. Muallif. Nomi. — Shahar: Nashriyot, yil. — bet.». Faqat haqiqatda mavjud, keng tanilgan manbalarni yoz; ishonching komil bo'lmaganini yozma.`;
  const body = ol.map((x, j) => x.k === 'sec' && parts[j] ? `${x.t}: ${String(parts[j]).slice(0, 700)}` : '').filter(Boolean).join('\n').slice(0, 6000);
  if (it.k === 'nutq') return head + `\nIsh qisqacha mazmuni:\n${body}\n\n${t.slides ? 'Taqdimot uchun' : 'Himoya uchun'} 5–7 daqiqalik nutq matnini yoz (700–900 so'z): salomlashuv, dolzarblik, maqsad va vazifalar, asosiy natijalar, takliflar, minnatdorchilik.`;
  if (it.k === 'savol') return head + `\nIsh qisqacha mazmuni:\n${body}\n\nKomissiya berishi mumkin bo'lgan 20 ta savol va har biriga 2–4 jumlalik javob yoz. Format: «1. Savol: ...» keyingi qatorda «Javob: ...».`;
  const n = it.k === 'slides' ? +o.pages || 12 : 12, sl = P.sl || {}, big = n >= 10;
  return head + (body ? `\nIsh mazmuni:\n${body}\n` : '') + `\n${n} ta slayddan iborat zamonaviy, ko'rgazmali taqdimot tuz. Faqat JSON massiv qaytar, boshqa hech narsa yozma.
Har bir slayd — obyekt: {"l":"tur","t":"sarlavha", ...maydonlar..., "n":"${sl.notes === "Yo'q" ? '' : "shu slayd uchun 2–3 jumlali nutq izohi"}"}.
Slayd turlari ("l"):
- "title" — 1-slayd: "t" mavzu nomi, "b": ["bir qatorli qisqa shior/izoh"] (talaba va rahbarni yozma).
- "agenda" — reja: "b": 4–7 ta bo'lim nomi.
- "cards" — 3–4 ta asosiy g'oya: "b": ["Qisqa sarlavha: bir jumlali izoh", ...].
- "bullets" — oddiy punktlar: "b": 3–5 ta qisqa punkt.
- "two" — taqqoslash: "h": ["chap sarlavha","o'ng sarlavha"], "b": [chap punktlar], "b2": [o'ng punktlar].
- "stats" — asosiy raqamlar: "s": [{"v":"45%","l":"bu raqam nimani bildiradi"}] — 3–4 ta, "b": [0–2 ta izoh].
- "chart" — diagramma: "c": {"type":"bar|line|pie","name":"ko'rsatkich nomi (birligi)","labels":["2021","2022",...],"values":[faqat raqamlar]}, "b": [1–3 ta xulosa], "src":"manba". pie — ulushlar uchun (yig'indisi 100), line — yillar bo'yicha o'zgarish, bar — taqqoslash. 3–8 ta qiymat.
- "table" — jadval: "tb": [["ustun 1","ustun 2","ustun 3"],["...","...","..."]] — sarlavha + 3–6 qator, 2–4 ustun; "b": [0–1 xulosa], "src":"manba".
- "image" — rasmli slayd: "img": "rasm qidirish uchun 2–4 so'zli INGLIZCHA ibora, aniq ko'rinadigan narsa (masalan: 'solar power plant', 'wheat field harvest', 'bank office')", "b": 2–4 punkt.
- "quote" — muhim iqtibos: "q": "iqtibos matni", "a": "muallif".
- "end" — oxirgi slayd: "t": "E'tiboringiz uchun rahmat!".
Tuzilish: 1-slayd title, 2-slayd agenda, oxirgisi end${sl.ref === "Yo'q" ? '' : ", undan oldingisi — asosiy manbalar (bullets, 4–6 ta manba)"}. Qolganlarida turlar aralash bo'lsin: ${big ? "kamida 2 ta chart (har xil type), 1 ta table, 1 ta stats, 1–2 ta image, 1 ta cards" : "kamida 1 ta chart, 1 ta table yoki stats, 1 ta image, 1 ta cards"}; bir xil tur ketma-ket kelmasin.
Raqamlar mavzuga mos va ishonarli bo'lsin: ish mazmunida raqamlar bo'lsa — o'shalarni ishlat; aniq manbasi bo'lmagan raqamlarda "src" ga "Taxminiy ma'lumotlar" deb yoz. Punktlar qisqa — har biri 14 so'zdan oshmasin. Matnlar ${P.til === 'Rus' ? 'rus' : P.til === 'Ingliz' ? 'ingliz' : "o'zbek"} tilida ("img" va "l" dan tashqari).`;
}

/* Reja nomlari: umumiy bo'lim nomlarini («1.1. Nazariy asoslar», «1-savol yoritilishi») AI mavzuga moslab qayta nomlaydi.
   Kirish, Xulosa, Adabiyotlar va maqolaning standart bo'limlari o'zgarmaydi; raqam (1.1.) saqlanadi. */
const FIXED = /^(Kirish|Xulosa|Annotatsiya|Tadqiqot metodlari|Natijalar|Muhokama)/i;
async function retitle(env, o, lang) {
  const idx = o.outline.map((x, i) => x.k === 'sec' && !FIXED.test(x.t) ? i : -1).filter(i => i >= 0);
  if (!idx.length) return { outline: o.outline, cost: 0 };
  const P = o.params || {}, pre = t => (t.match(/^\d+(\.\d+)*\.\s*/) || [''])[0];
  const list = idx.map(i => `— ${o.outline[i].t}`).join('\n');
  const prompt = `Mavzu: «${o.topic}». Ish turi: ${TYPES[o.type].name}.${P.tit?.otm ? ' OTM: ' + P.tit.otm + '.' : ''}\nQuyidagi bo'limlar umumiy nomlangan. Har biriga shu mavzuga aniq mos, ilmiy uslubdagi nom ber (4–12 so'z), ${lang}. Bo'limlar ketma-ketligi va vazifasi saqlansin (1.x — nazariy, 2.x — tahlil/amaliy, 3.x — takliflar), nomlar bir-birini takrorlamasin, raqam qo'yma.\n${list}\n\nFaqat JSON qaytar: [\"1-bo'lim nomi\", \"2-bo'lim nomi\", ...] — aynan ${idx.length} ta.`;
  const r = await ai(env, o.plan, SYS(lang), prompt, 2048);
  let arr; try { arr = JSON.parse(r.text.replace(/```json|```/g, '').match(/\[[\s\S]*\]/)[0]); } catch { arr = null; }
  if (!Array.isArray(arr) || arr.length !== idx.length || !arr.every(x => typeof x === 'string' && x.trim().length >= 3 && x.length <= 160)) return { outline: o.outline, cost: r.cost };
  const out = o.outline.map(x => ({ ...x }));
  idx.forEach((i, n) => { out[i].t = pre(out[i].t) + arr[n].trim().replace(/^\d+(\.\d+)*\.?\s*/, '').replace(/[.\s]+$/, '').replace(/^«([^«»]*)»$|^"([^"]*)"$/, '$1$2'); });
  return { outline: out, cost: r.cost };
}

const maxTok = it => it.k === 'slides' || it.k === 'slayd' ? 12000 : 8192;
function clean(it, text) {
  if (it.k === 'slides' || it.k === 'slayd') {
    const m = text.replace(/```json|```/g, '').match(/\[[\s\S]*\]/);
    try { return JSON.parse(m[0]); } catch { throw new Error('slaydlar JSON emas'); }
  }
  return text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,2}(?!#)\s*/gm, '## ').replace(/^#{3,}\s*/gm, '## ').replace(/^\*\s+/gm, '— ');
}

/* ---------- Ommaviy xabar (rassilka): har chaqiruvda 20 tadan ---------- */
const CAST = { all: '1=1', bot: 'u.site=0', site: 'u.site=1', noorder: 'NOT EXISTS (SELECT 1 FROM orders o WHERE o.user_id=u.id)', paid: 'EXISTS (SELECT 1 FROM orders o WHERE o.user_id=u.id AND o.paid_at IS NOT NULL)' };
const castWhere = t => `u.nomail=0 AND u.blocked=0 AND u.tg_id NOT LIKE 'test%' AND ${CAST[t] || CAST.all}`;
async function castTick(env) {
  const c = await env.DB.prepare('SELECT * FROM casts WHERE done=0 ORDER BY id LIMIT 1').first();
  if (!c || !env.TG_TOKEN) return;
  const lk = await env.DB.prepare('UPDATE casts SET lock_until=? WHERE id=? AND lock_until<?').bind(now() + 55000, c.id, now()).run();
  if (!lk.meta.changes) return;
  const rows = (await env.DB.prepare(`SELECT u.id, u.tg_id FROM users u WHERE u.id>? AND ${castWhere(c.target)} ORDER BY u.id LIMIT 20`).bind(c.last_id).all()).results;
  const origin = (await kvGet(env, 'origin')) || '', kb = origin ? { inline_keyboard: [[{ text: "🌐 Saytga o'tish", url: origin }]] } : undefined;
  let ok = 0, last = c.last_id; const blocked = [];
  for (const r of rows) {
    const j = await tg(env, 'sendMessage', { chat_id: r.tg_id, text: c.text + "\n\n— Bunday xabarlar kerak bo'lmasa: /stop", reply_markup: kb }).catch(() => ({}));
    if (j.ok) ok++; else if (j.error_code === 403) blocked.push(r.id);
    last = r.id; await new Promise(z => setTimeout(z, 50));
  }
  if (blocked.length) await env.DB.prepare(`UPDATE users SET blocked=1 WHERE id IN (${blocked.map(() => '?').join(',')})`).bind(...blocked).run();
  await env.DB.prepare('UPDATE casts SET last_id=?, sent=sent+?, failed=failed+?, done=?, lock_until=0 WHERE id=?').bind(last, ok, rows.length - ok, rows.length < 20 ? 1 : 0, c.id).run();
}

/* To'lov eslatmasi: buyurtma berib 2,5 soat ichida to'lamagan (chek ham yubormagan) mijozga bot bir marta eslatadi */
async function remindTick(env) {
  if (!env.TG_TOKEN) return;
  const t = now(), rows = (await env.DB.prepare("SELECT o.id, o.topic, o.price, o.type, u.tg_id FROM orders o JOIN users u ON u.id=o.user_id WHERE o.status='new' AND o.reminded=0 AND o.receipt_at IS NULL AND o.created<? AND o.created>? AND u.blocked=0 AND u.tg_id NOT LIKE 'test%' ORDER BY o.created LIMIT 10")
    .bind(t - 150 * 60000, t - 24 * 3600000).all()).results;
  if (!rows.length) return;
  const origin = (await kvGet(env, 'origin')) || '';
  for (const o of rows) {
    const r = await env.DB.prepare('UPDATE orders SET reminded=1 WHERE id=? AND reminded=0').bind(o.id).run();
    if (!r.meta.changes) continue;
    await kvSet(env, 'await:' + o.tg_id, o.id);
    const j = await tg(env, 'sendMessage', { chat_id: o.tg_id, text: `⏳ Buyurtmangiz to'lovni kutmoqda\n\n${TYPES[o.type]?.name || ''}: «${o.topic.slice(0, 100)}»\nSumma: ${fmtSom(o.price)}\n\nTo'lov qilsangiz, ishingiz darhol yozila boshlaydi:\n1) Shu kartaga o'tkazing:\n${PAY.card}\n${PAY.owner}\n2) Chekni (skrinshot) shu chatga rasm qilib yuboring.\n\nSavol bo'lsa: ${PAY.tg}`, reply_markup: origin ? { inline_keyboard: [[{ text: "📂 Buyurtmani ko'rish", url: origin + '/?o=' + o.id }]] } : undefined });
    if (j.error_code === 403) await env.DB.prepare('UPDATE users SET blocked=1 WHERE tg_id=?').bind(o.tg_id).run();
  }
}

/* ---------- Admin: kunlik hisobot (har kuni 21:00, Toshkent) ---------- */
async function dayReport(env, d = tday()) {
  const t0 = Date.parse(d) - 5 * 3600000, t1 = t0 + 864e5, f = (await funnelOf(env, d, d))[0] || {};
  const one = (q, ...b) => env.DB.prepare(q).bind(...b).first();
  const pd = await one("SELECT COUNT(*) n, COALESCE(SUM(price),0) s, COALESCE(SUM(cost),0) c FROM orders WHERE paid_at>=? AND paid_at<? AND status!='cancelled' AND COALESCE(code,'')!='FREE'", t0, t1);
  const py = await one("SELECT COALESCE(SUM(price),0) s FROM orders WHERE paid_at>=? AND paid_at<? AND status!='cancelled' AND COALESCE(code,'')!='FREE'", t0 - 864e5, t0);
  const fr = await one("SELECT COUNT(*) n FROM orders WHERE code='FREE' AND created>=? AND created<?", t0, t1);
  const nu = await one("SELECT COUNT(*) n FROM users WHERE created>=? AND created<? AND tg_id NOT LIKE 'test%'", t0, t1);
  const un = await one("SELECT COUNT(*) n, COALESCE(SUM(price),0) s FROM orders WHERE status='new' AND created>?", now() - 3 * 864e5);
  const rc = await one("SELECT COUNT(*) n FROM orders WHERE status='new' AND receipt_at IS NOT NULL");
  const er = await one("SELECT COUNT(*) n FROM orders WHERE err IS NOT NULL AND status IN ('writing','error')");
  const wr = await one("SELECT COUNT(*) n FROM orders WHERE status='writing' AND err IS NULL");
  const top = (await env.DB.prepare("SELECT type, COUNT(*) n FROM orders WHERE paid_at>=? AND paid_at<? AND status!='cancelled' GROUP BY type ORDER BY n DESC LIMIT 3").bind(t0, t1).all()).results;
  const dif = py.s ? Math.round((pd.s - py.s) / py.s * 100) : null;
  const [y, m, dd] = d.split('-');
  return [`📊 Kunlik hisobot · ${dd}.${m}.${y}`, '',
    `💰 Tushum: ${fmtSom(pd.s)}${dif === null ? '' : ` (kechagiga nisbatan ${dif >= 0 ? '+' : ''}${dif}%)`}`,
    `🧾 To'langan buyurtma: ${pd.n}${fr.n ? ` · 🎁 bepul taqdimot: ${fr.n}` : ''}`,
    `🤖 AI xarajati: $${(+pd.c).toFixed(2)}`, '',
    `👀 Saytga kirdi: ${f.v || 0}`, `🖱 Ish turini tanladi: ${f.w || 0}`, `🔑 Hisobga kirdi: ${f.l || 0}`, `📝 Buyurtma berdi: ${f.o || 0}`, `👤 Yangi foydalanuvchi: ${nu.n}`,
    top.length ? `\n🏆 Ko'p sotilgan: ${top.map(r => `${TYPES[r.type]?.name || r.type} (${r.n})`).join(', ')}` : '', '',
    `⏳ To'lov kutayotgan (3 kun): ${un.n} ta · ${fmtSom(un.s)}`, rc.n ? `🧾 Tekshirilmagan chek: ${rc.n} ta` : '',
    `✍️ Hozir yozilmoqda: ${wr.n}`, er.n ? `⚠️ Xatoda turgan: ${er.n} ta — admin panelda «Qayta» ni bosing` : ''].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n').trim();
}
async function reportTick(env) {
  const t = now(), d = tday(t), h = new Date(t + 5 * 3600000).getUTCHours();
  if (h < 21 || (await kvGet(env, 'repOff')) === '1' || (await kvGet(env, 'repDay')) === d || !(await kvGet(env, 'adminChat'))) return;
  const r = await env.DB.prepare("INSERT INTO kv(k,v) VALUES('repDay',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE v!=excluded.v").bind(d).run();
  if (!r.meta.changes) return;
  const origin = (await kvGet(env, 'origin')) || '';
  await notifyAdmin(env, await dayReport(env, d), origin ? { reply_markup: { inline_keyboard: [[{ text: '⚙️ Admin panel', url: origin + '/admin' }]] } } : {});
}

/* ---------- Admin: to'lamay ketganlarga qo'lda eslatma (bitta buyurtmaga 12 soatda 1 marta) ---------- */
async function nudge(env, ids, pc) {
  const promo = pc ? await promoOf(env, pc) : null, origin = (await kvGet(env, 'origin')) || '';
  let sent = 0, skip = 0;
  for (const id of ids.slice(0, 40)) {
    const o = await env.DB.prepare("SELECT o.id, o.topic, o.price, o.type, o.bill, u.tg_id FROM orders o JOIN users u ON u.id=o.user_id WHERE o.id=? AND o.status='new' AND u.blocked=0 AND u.tg_id NOT LIKE 'test%'").bind(String(id)).first();
    const last = +(await kvGet(env, 'nudge:' + id) || 0);
    if (!o || now() - last < 12 * 3600000) { skip++; continue; }
    const has = JSON.parse(o.bill || '{}').code, np = promo && !has ? Math.round(o.price * (100 - promo.pct) / 100 / 100) * 100 : 0;
    const text = `👋 Buyurtmangiz hali kutyapti!\n\n${TYPES[o.type]?.name || ''}: «${o.topic.slice(0, 100)}»\nSumma: ${fmtSom(o.price)}` +
      (np ? `\n\n🎁 Siz uchun maxsus: ${promo.code} promokodi bilan −${promo.pct}% — atigi ${fmtSom(np)}.\nBuyurtmani ochib, promokodni kiriting.` : '') +
      `\n\nTo'lov qilsangiz, ishingiz darhol yozila boshlaydi. Savol bo'lsa: ${PAY.tg}`;
    const j = await tg(env, 'sendMessage', { chat_id: o.tg_id, text, reply_markup: origin ? { inline_keyboard: [[{ text: "📂 Buyurtmani ochish", url: origin + '/?o=' + o.id }]] } : undefined }).catch(() => ({}));
    if (j.ok) { sent++; await kvSet(env, 'nudge:' + id, now()); await kvSet(env, 'await:' + o.tg_id, o.id); } else { skip++; if (j.error_code === 403) await env.DB.prepare('UPDATE users SET blocked=1 WHERE tg_id=?').bind(o.tg_id).run(); }
    await new Promise(z => setTimeout(z, 60));
  }
  return { sent, skip, promo: promo ? promo.code : null };
}

async function work(env, id, budget) {
  const t0 = now();
  const lock = await env.DB.prepare("UPDATE orders SET lock_until=? WHERE id=? AND status='writing' AND lock_until<?").bind(t0 + 200000, id, t0).run();
  if (!lock.meta.changes) return 'busy';
  try {
    for (let first = true; first || now() - t0 < budget; first = false) {
      const row = await env.DB.prepare('SELECT * FROM orders WHERE id=?').bind(id).first();
      if (!row || row.status !== 'writing') return 'stopped';
      const o = { ...row, params: JSON.parse(row.params || '{}'), adds: JSON.parse(row.adds || '[]'), outline: JSON.parse(row.outline || '[]'), pages: JSON.parse(row.params || '{}').bet };
      const parts = JSON.parse(row.parts || '[]');
      const lang = LANGS[o.params.til] || LANGS["O'zbek"];
      if ((row.redo ?? -1) >= 0) {
        const i = row.redo, it = o.outline[i];
        const r = await ai(env, o.plan, SYS(lang), promptOf(o, i, parts) + "\n\nMuhim: bu qismni qaytadan yoz — avvalgi variantdan farqli, yanada mazmunli va aniq bo'lsin.", maxTok(it));
        parts[i] = clean(it, r.text);
        await env.DB.prepare("UPDATE orders SET parts=?, cost=cost+?, err=NULL, redo=-1, status='done', lock_until=0 WHERE id=? AND status='writing'").bind(JSON.stringify(parts), r.cost, id).run();
        return 'done';
      }
      if (o.step >= o.outline.length) {
        const fin = await env.DB.prepare("UPDATE orders SET status='done', done_at=?, lock_until=0 WHERE id=? AND status='writing'").bind(now(), id).run();
        if (!fin.meta.changes) return 'stopped';
        const u = await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(o.user_id).first();
        const origin = (await kvGet(env, 'origin')) || '';
        await notifyAdmin(env, `✅ Tayyor: ${id} · ${TYPES[o.type].name}\n«${o.topic.slice(0, 100)}»\nMijoz: ${who(u)} · AI xarajati: $${(+o.cost || 0).toFixed(3)}`);
        if (u && u.notify && env.TG_TOKEN) await tg(env, 'sendMessage', { chat_id: u.tg_id, text: `🎉 «${o.topic.slice(0, 80)}» — ${TYPES[o.type].name.toLowerCase()}ingiz tayyor!\n\nFayllarni kabinetdan yuklab oling. Topshirishdan oldin matnni o'qib chiqing va manbalarni tekshiring.`, reply_markup: { inline_keyboard: [[{ text: '📂 Kabinetni ochish', url: origin + '/?o=' + id }]] } });
        return 'done';
      }
      if (o.step === 0 && !o.params.ttl) {
        let res = { outline: o.outline, cost: 0 };
        try { res = await retitle(env, o, lang); } catch (e) { /* nomlar umumiyligicha qoladi — yozish to'xtamaydi */ }
        await env.DB.prepare("UPDATE orders SET outline=?, params=?, cost=cost+?, lock_until=? WHERE id=? AND step=0").bind(JSON.stringify(res.outline), JSON.stringify({ ...o.params, ttl: 1 }), res.cost, now() + 200000, id).run();
        continue;
      }
      const it = o.outline[o.step];
      const r = await ai(env, o.plan, SYS(lang), promptOf(o, o.step, parts), maxTok(it));
      parts[o.step] = clean(it, r.text);
      await env.DB.prepare('UPDATE orders SET parts=?, step=step+1, cost=cost+?, err=NULL, lock_until=? WHERE id=?').bind(JSON.stringify(parts), r.cost, now() + 200000, id).run();
    }
    return 'more';
  } catch (e) {
    const msg = String(e.message || e).slice(0, 300);
    await env.DB.prepare('UPDATE orders SET err=? WHERE id=?').bind(msg, id).run();
    const k = 'errNote:' + id;
    if (now() - +((await kvGet(env, k)) || 0) > 30 * 60000) { await kvSet(env, k, now()); await notifyAdmin(env, `⚠️ AI xatosi: buyurtma ${id}\n${msg.slice(0, 200)}\n\nTizim o'zi qayta urinadi. Uzoq davom etsa — admin paneldagi «Qayta» tugmasi.`); }
    return 'error';
  } finally {
    await env.DB.prepare('UPDATE orders SET lock_until=0 WHERE id=? AND status=?').bind(id, 'writing').run();
  }
}

const IMG_BAD = /logo|flag|map|coat.of.arms|diagram|chart|graph|icon|seal|emblem|signature|scan|page|book|\.(svg|tif|tiff|gif|pdf|djvu)$/i;
async function imgSearch(url, ctx) {
  const q = String(url.searchParams.get('q') || '').replace(/[^\p{L}\p{N} '-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).toLowerCase();
  if (q.length < 3) return new Response('', { status: 400 });
  const key = new Request('https://img.cache/' + encodeURIComponent(q)), cache = caches.default;
  const hit = await cache.match(key); if (hit) return hit;
  const H = { 'user-agent': 'BitiruvSlides/1.0 (presentation image search)', 'api-user-agent': 'BitiruvSlides/1.0' };
  const find = async s => {
    const api = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=20&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1280&gsrsearch=' + encodeURIComponent('filetype:bitmap ' + s);
    const j = await fetch(api, { headers: H, signal: AbortSignal.timeout(8000) }).then(r => r.json()).catch(() => ({}));
    return Object.values(j.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0)).map(p => ({ t: p.title, i: p.imageinfo?.[0] || {} }))
      .filter(x => /jpeg|png|webp/.test(x.i.mime || '') && x.i.width >= 900 && x.i.width / x.i.height > .9 && x.i.width / x.i.height < 2.4 && !IMG_BAD.test(x.t) && x.i.thumburl);
  };
  let list = await find(q);
  if (!list.length && q.includes(' ')) list = await find(q.split(' ').slice(0, 2).join(' '));
  for (const x of list.slice(0, 3)) {
    const r = await fetch(x.i.thumburl, { headers: H, signal: AbortSignal.timeout(10000) }).catch(() => null);
    if (!r || !r.ok || !/^image\//.test(r.headers.get('content-type') || '')) continue;
    const res = new Response(r.body, { headers: { 'content-type': r.headers.get('content-type'), 'cache-control': 'public, max-age=604800', 'x-source': x.i.descriptionurl || '' } });
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  }
  return new Response('', { status: 404, headers: { 'cache-control': 'public, max-age=3600' } });
}

const pub = (o, full) => {
  const out = { id: o.id, type: o.type, typeName: TYPES[o.type]?.name, topic: o.topic, plan: o.plan, adds: JSON.parse(o.adds || '[]'), price: o.price, bill: JSON.parse(o.bill || '{}'), status: o.status, step: o.step, outline: JSON.parse(o.outline || '[]'), err: o.err, created: o.created, done_at: o.done_at, receipt_at: o.receipt_at, redo: o.redo ?? -1, redos: o.redos || 0, redoMax: REDO_MAX, params: JSON.parse(o.params || '{}') };
  if (full) out.parts = JSON.parse(o.parts || '[]');
  return out;
};

/* ---------- API ---------- */
async function api(req, env, url, ctx) {
  const p = url.pathname, M = req.method, origin = url.origin;
  const body = M === 'POST' && p !== '/api/tgfile' ? await req.json().catch(() => ({})) : {};

  if (p === '/api/tg/hook') return onTelegram(req, env, body);
  if (p === '/api/tg/info') { const r = await tg(env, 'getWebhookInfo', {}); const x = r.result || {}; return json({ ok: r.ok, url: x.url, pending: x.pending_update_count, err: x.last_error_message, errAt: x.last_error_date, ip: x.ip_address }); }
  if (p === '/api/config') { const off = JSON.parse((await kvGet(env, 'off')) || '{}'); return json({ bot: BOT, pay: PAY, plans: Object.fromEntries(Object.keys(PLANS).map(k => [k, planOn(env, k) && !off[k]])) }); }

  /* Tashrif statistikasi (shaxsiy ma'lumotsiz: faqat brauzerning tasodifiy belgisi) */
  if (p === '/api/hit' && M === 'POST') {
    const vid = String(body.vid || ''), ev = String(body.ev || '');
    if (/^[A-Za-z0-9_-]{8,40}$/.test(vid) && ['v', 'w', 'l'].includes(ev)) await env.DB.prepare('INSERT OR IGNORE INTO hits(day,vid,ev) VALUES(?,?,?)').bind(tday(), vid, ev).run();
    return json({ ok: true });
  }
  /* Taqdimot rasmlari: Wikimedia Commons'dan erkin litsenziyali rasm (natija bir hafta keshda saqlanadi) */
  if (p === '/api/img') return imgSearch(url, ctx);
  if (p === '/api/reviews') {
    const rows = (await env.DB.prepare('SELECT r.stars, r.text, r.created, o.type, u.tg_name FROM reviews r JOIN orders o ON o.id=r.order_id JOIN users u ON u.id=r.user_id WHERE r.shown=1 AND r.stars IS NOT NULL ORDER BY r.created DESC LIMIT 12').all()).results;
    const nm = s => { const [a, b] = String(s || 'Mijoz').trim().split(/\s+/); return a.slice(0, 20) + (b ? ' ' + b[0] + '.' : ''); };
    return json({ reviews: rows.map(r => ({ stars: r.stars, text: r.text || '', created: r.created, type: TYPES[r.type]?.name || '', name: nm(r.tg_name) })) });
  }
  /* Talablarni rasmdan o'qish: brauzer rasmni kichraytirib yuboradi, AI talablarni JSON qilib qaytaradi */
  if (p === '/api/req-photo' && M === 'POST') {
    const m = String(body.img || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!m || m[2].length > 4e6) return json({ error: "Rasm noto'g'ri yoki juda katta" }, 400);
    const ip = req.headers.get('cf-connecting-ip') || 'x';
    if (!(await limitOk(env, 'r' + ip, 20))) return json({ error: "Bugungi limit tugadi — talablarni qo'lda kiriting" }, 429);
    try { const d = await gemJSON(env, m[1], m[2], REQ_PROMPT); await kvSet(env, 'stat:reqphoto:' + tday(), +(await kvGet(env, 'stat:reqphoto:' + tday()) || 0) + 1); return json(d); }
    catch (e) { return json({ error: "Rasmni o'qib bo'lmadi. Aniqroq rasmga oling yoki qo'lda kiriting." }, 502); }
  }
  /* Ovozli buyurtma qoralamasi (bot yaratadi, sayt ochadi) */
  if (p === '/api/draft') {
    const t = String(url.searchParams.get('d') || '');
    const d = /^[A-Za-z0-9_-]{16}$/.test(t) ? JSON.parse((await kvGet(env, 'draft:' + t)) || 'null') : null;
    return d && d.exp > now() ? json(d) : json({ error: 'Qoralama topilmadi yoki eskirgan' }, 404);
  }
  if (p === '/api/promo') {
    const r = await promoOf(env, String(url.searchParams.get('c') || '').trim().toUpperCase());
    return r ? json({ code: r.code, pct: r.pct, until: r.until || 0 }) : json({ error: "Bunday promokod yo'q yoki muddati tugagan" }, 404);
  }
  if (p === '/api/auth/start' && M === 'POST') {
    ctx.waitUntil(ensureHook(env, origin));
    const t = rnd(24);
    await env.DB.prepare('INSERT INTO logins(token,exp) VALUES(?,?)').bind(t, now() + 15 * 60000).run();
    return json({ token: t, link: `https://t.me/${BOT}?start=login_${t}` });
  }
  if (p === '/api/auth/poll') {
    const t = url.searchParams.get('t') || '';
    const row = await env.DB.prepare('SELECT user_id, exp FROM logins WHERE token=?').bind(t).first();
    if (!row || row.exp < now()) return json({ ok: false, expired: true });
    if (!row.user_id) return json({ ok: false });
    const s = rnd(32);
    await env.DB.batch([env.DB.prepare('INSERT INTO sessions(token,user_id,exp) VALUES(?,?,?)').bind(s, row.user_id, now() + 60 * 864e5), env.DB.prepare('DELETE FROM logins WHERE token=?').bind(t)]);
    const u = await env.DB.prepare('SELECT tg_name, tg_user FROM users WHERE id=?').bind(row.user_id).first();
    return json({ ok: true, session: s, user: u });
  }

  /* Telegram ilovasi (Mini App) ichida avtomatik kirish: initData imzosi bot tokeni bilan tekshiriladi */
  if (p === '/api/auth/webapp' && M === 'POST') {
    const q = new URLSearchParams(String(body.initData || '')), hash = q.get('hash') || '';
    q.delete('hash');
    const dcs = [...q.entries()].map(([k, v]) => k + '=' + v).sort().join('\n');
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('WebAppData'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const secret = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(env.TG_TOKEN || ''));
    const k2 = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = [...new Uint8Array(await crypto.subtle.sign('HMAC', k2, new TextEncoder().encode(dcs)))].map(b => b.toString(16).padStart(2, '0')).join('');
    const au = JSON.parse(q.get('user') || '{}');
    if (!env.TG_TOKEN || !hash || !same(sig, hash) || !au.id || now() / 1000 - +(q.get('auth_date') || 0) > 86400) return json({ error: "Telegram ma'lumoti tasdiqlanmadi" }, 401);
    const name = [au.first_name, au.last_name].filter(Boolean).join(' ');
    await env.DB.prepare('INSERT INTO users(tg_id,tg_name,tg_user,created,last_seen,site) VALUES(?,?,?,?,?,1) ON CONFLICT(tg_id) DO UPDATE SET tg_name=excluded.tg_name, tg_user=excluded.tg_user, last_seen=excluded.last_seen, site=1')
      .bind(String(au.id), name, au.username || '', now(), now()).run();
    const u = await env.DB.prepare('SELECT id, tg_name, tg_user FROM users WHERE tg_id=?').bind(String(au.id)).first();
    const s = rnd(32);
    await env.DB.prepare('INSERT INTO sessions(token,user_id,exp) VALUES(?,?,?)').bind(s, u.id, now() + 60 * 864e5).run();
    ctx.waitUntil(ensureHook(env, origin));
    return json({ ok: true, session: s, user: { tg_name: u.tg_name, tg_user: u.tg_user } });
  }

  /* --- admin --- */
  if (p === '/api/admin/login' && M === 'POST') {
    await new Promise(z => setTimeout(z, 600));
    if (!env.ADMIN_PASS || typeof body.pass !== 'string' || !same(await sha(body.pass), await sha(env.ADMIN_PASS))) return json({ ok: false }, 401);
    ctx.waitUntil(ensureHook(env, origin));
    const exp = now() + 12 * 3600000;
    return json({ ok: true, token: exp + '.' + await hmac(env.ADMIN_PASS, 'admin:' + exp) });
  }
  if (p.startsWith('/api/admin/')) {
    if (!await adminOk(req, env)) return json({ error: 'admin' }, 401);
    if (p === '/api/admin/funnel') {
      const ok = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
      let a = url.searchParams.get('a'), b = url.searchParams.get('b');
      if (!ok(a) || !ok(b)) { a = tday(now() - 6 * 864e5); b = tday(); }
      if (a > b) [a, b] = [b, a];
      if (Date.parse(b) - Date.parse(a) > 92 * 864e5) a = new Date(Date.parse(b) - 92 * 864e5).toISOString().slice(0, 10);
      return json({ a, b, funnel: await funnelOf(env, a, b) });
    }
    if (p === '/api/admin/stats') {
      const orders = (await env.DB.prepare('SELECT o.*, u.tg_user, u.tg_name FROM orders o LEFT JOIN users u ON u.id=o.user_id ORDER BY o.created DESC LIMIT 200').all()).results;
      const codes = (await env.DB.prepare('SELECT * FROM codes ORDER BY created DESC LIMIT 60').all()).results;
      const people = (await env.DB.prepare("SELECT u.id, u.tg_name, u.tg_user, u.created, u.last_seen, u.site, COUNT(o.id) n, SUM(CASE WHEN o.paid_at IS NOT NULL THEN 1 ELSE 0 END) paid, SUM(CASE WHEN o.paid_at IS NOT NULL AND o.status!='cancelled' THEN o.price ELSE 0 END) sum FROM users u LEFT JOIN orders o ON o.user_id=u.id WHERE u.tg_id NOT LIKE 'test%' GROUP BY u.id ORDER BY COALESCE(u.last_seen,u.created) DESC LIMIT 500").all()).results;
      const users = people.length;
      const off = JSON.parse((await kvGet(env, 'off')) || '{}');
      const from = +(await kvGet(env, 'statsFrom') || 0);
      const promos = (await env.DB.prepare('SELECT * FROM promos ORDER BY created DESC').all()).results;
      const casts = (await env.DB.prepare('SELECT id, text, target, created, total, sent, failed, done FROM casts ORDER BY id DESC LIMIT 5').all()).results;
      const adminTg = !!(await kvGet(env, 'adminChat'));
      const reviews = (await env.DB.prepare('SELECT r.*, o.topic, o.type, u.tg_name, u.tg_user FROM reviews r LEFT JOIN orders o ON o.id=r.order_id LEFT JOIN users u ON u.id=r.user_id ORDER BY COALESCE(r.created, r.asked) DESC LIMIT 100').all()).results;
      ctx.waitUntil(ensureHook(env, origin));
      const funnel = await funnelOf(env, tday(now() - 6 * 864e5), tday());
      const nudges = Object.fromEntries((await env.DB.prepare("SELECT k, v FROM kv WHERE k LIKE 'nudge:%'").all()).results.map(r => [r.k.slice(6), +r.v]));
      const repOn = (await kvGet(env, 'repOff')) !== '1';
      return json({ reviews, funnel, nudges, repOn, from, people, promos, casts, adminTg, orders: orders.map(o => ({ ...pub(o), uid: o.user_id, user: o.tg_user ? '@' + o.tg_user : o.tg_name, cost: o.cost, paid_at: o.paid_at })), codes, users, plans: Object.fromEntries(Object.keys(PLANS).map(k => [k, { key: planOn(env, k), on: !off[k], ai: PLANS[k].ai }])) });
    }
    if (p === '/api/admin/report' && M === 'POST') {
      if (body.act === 'toggle') { await kvSet(env, 'repOff', body.on ? '0' : '1'); return json({ ok: true }); }
      if (body.act === 'text') return json({ text: await dayReport(env) });
      if (!(await kvGet(env, 'adminChat'))) return json({ error: "Avval Telegramni ulang" }, 400);
      const j = await notifyAdmin(env, await dayReport(env));
      return j && j.ok ? json({ ok: true }) : json({ error: "Telegramga yuborilmadi" }, 400);
    }
    if (p === '/api/admin/nudge' && M === 'POST') {
      const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
      if (!ids.length) return json({ error: 'Buyurtma tanlanmagan' }, 400);
      if (!env.TG_TOKEN) return json({ error: 'Bot ulanmagan' }, 400);
      const pc = String(body.promo || '').trim().toUpperCase();
      if (pc && !(await promoOf(env, pc))) return json({ error: `${pc} promokodi faol emas` }, 400);
      return json(await nudge(env, ids, pc));
    }
    if (p === '/api/admin/user') {
      const id = +url.searchParams.get('id');
      const u = await env.DB.prepare('SELECT id, tg_id, tg_name, tg_user, created, last_seen, site, nomail, blocked, notify FROM users WHERE id=?').bind(id).first();
      if (!u) return json({ error: 'Foydalanuvchi topilmadi' }, 404);
      const orders = (await env.DB.prepare('SELECT o.id, o.type, o.topic, o.plan, o.price, o.status, o.created, o.paid_at, o.code, o.err, o.bill, r.stars, r.text rv FROM orders o LEFT JOIN reviews r ON r.order_id=o.id WHERE o.user_id=? ORDER BY o.created DESC LIMIT 100').bind(id).all()).results;
      return json({ user: u, orders: orders.map(o => ({ ...o, typeName: TYPES[o.type]?.name, promo: JSON.parse(o.bill || '{}').code || null, bill: undefined })) });
    }
    if (p === '/api/admin/code' && M === 'POST') {
      const c = 'BTR-' + code(4);
      await env.DB.prepare('INSERT INTO codes(code,created) VALUES(?,?)').bind(c, now()).run();
      return json({ code: c });
    }
    if (p === '/api/admin/plan' && M === 'POST') {
      const off = JSON.parse((await kvGet(env, 'off')) || '{}'); off[body.plan] = !body.on; await kvSet(env, 'off', JSON.stringify(off));
      return json({ ok: true });
    }
    if (p === '/api/admin/tglink' && M === 'POST') {
      const t = rnd(24).replace(/\./g, ''), cd = 'ADM-' + code(6);
      await kvSet(env, 'adminLink', t + '.' + (now() + 15 * 60000) + '.' + cd);
      ctx.waitUntil(ensureHook(env, origin));
      return json({ link: `https://t.me/${BOT}?start=admin_${t}`, code: cd, bot: BOT });
    }
    if (p === '/api/admin/review' && M === 'POST') {
      const r = await env.DB.prepare('UPDATE reviews SET shown=? WHERE order_id=? AND stars IS NOT NULL').bind(body.show ? 1 : 0, String(body.id || '')).run();
      return r.meta.changes ? json({ ok: true }) : json({ error: 'Sharh topilmadi' }, 400);
    }
    if (p === '/api/admin/tgoff' && M === 'POST') { await kvDel(env, 'adminChat'); return json({ ok: true }); }
    if (p === '/api/admin/promo' && M === 'POST') {
      const c = String(body.code || '').trim().toUpperCase();
      if (body.act === 'add') {
        if (!/^[A-Z0-9_-]{3,20}$/.test(c)) return json({ error: "Kod 3–20 ta harf/raqam bo'lsin" }, 400);
        const pct = Math.round(+body.pct);
        if (!(pct >= 1 && pct <= 90)) return json({ error: 'Chegirma 1–90% oralig\'ida bo\'lsin' }, 400);
        const days = Math.max(0, +body.days || 0), max = Math.max(0, Math.round(+body.max || 0));
        await env.DB.prepare('INSERT INTO promos(code,pct,until,max_uses,used,active,created) VALUES(?,?,?,?,0,1,?) ON CONFLICT(code) DO UPDATE SET pct=excluded.pct, until=excluded.until, max_uses=excluded.max_uses, active=1')
          .bind(c, pct, days ? now() + days * 864e5 : 0, max, now()).run();
      } else if (body.act === 'toggle') await env.DB.prepare('UPDATE promos SET active=1-active WHERE code=?').bind(c).run();
      else if (body.act === 'del') await env.DB.prepare('DELETE FROM promos WHERE code=?').bind(c).run();
      else return json({ error: "Noto'g'ri amal" }, 400);
      return json({ ok: true });
    }
    if (p === '/api/admin/cast' && M === 'POST') {
      const t = CAST[body.target] ? body.target : 'all';
      const n = (await env.DB.prepare(`SELECT COUNT(*) n FROM users u WHERE ${castWhere(t)}`).first()).n;
      if (body.count) return json({ n });
      if (body.stop) { await env.DB.prepare('UPDATE casts SET done=1 WHERE done=0').run(); return json({ ok: true }); }
      const text = String(body.text || '').trim().slice(0, 3500);
      if (text.length < 3) return json({ error: 'Xabar matnini yozing' }, 400);
      if (await env.DB.prepare('SELECT id FROM casts WHERE done=0').first()) return json({ error: 'Oldingi xabar hali yuborilmoqda' }, 400);
      await env.DB.prepare('INSERT INTO casts(text,target,created,total) VALUES(?,?,?,?)').bind(text, t, now(), n).run();
      ctx.waitUntil(castTick(env));
      return json({ ok: true, n });
    }
    if (p === '/api/admin/reset' && M === 'POST') { await kvSet(env, 'statsFrom', now()); return json({ ok: true }); }
    if (p === '/api/admin/order' && M === 'POST') {
      const id = String(body.id || ''), a = body.act;
      if (a === 'approve') return await approve(env, id, 'ADMIN') ? json({ ok: true }) : json({ error: "Bu holatda bajarib bo'lmaydi" }, 400);
      const q = {
        pause: "UPDATE orders SET status='paused' WHERE id=? AND status='writing'",
        resume: "UPDATE orders SET status='writing', err=NULL, lock_until=0 WHERE id=? AND status='paused'",
        cancel: "UPDATE orders SET status='cancelled', lock_until=0 WHERE id=? AND status IN ('new','writing','paused')",
        restart: "UPDATE orders SET status='writing', step=0, parts='[]', err=NULL, lock_until=0, done_at=NULL, redo=-1 WHERE id=? AND status IN ('writing','paused','cancelled','done') AND paid_at IS NOT NULL",
        delete: "DELETE FROM orders WHERE id=?"
      }[a];
      if (!q) return json({ error: "Noto'g'ri amal" }, 400);
      const r = await env.DB.prepare(q).bind(id).run();
      if (!r.meta.changes) return json({ error: "Bu holatda bajarib bo'lmaydi" }, 400);
      if (a === 'cancel' || a === 'pause') {
        const o = await env.DB.prepare('SELECT o.topic, u.tg_id, u.notify FROM orders o JOIN users u ON u.id=o.user_id WHERE o.id=?').bind(id).first();
        if (o && o.notify && env.TG_TOKEN) await tg(env, 'sendMessage', { chat_id: o.tg_id, text: a === 'cancel' ? `«${o.topic.slice(0, 80)}» buyurtmangiz bekor qilindi. Savollar bo'lsa: ${PAY.tg}` : `«${o.topic.slice(0, 80)}» buyurtmangiz vaqtincha to'xtatildi. Tez orada davom ettiriladi.` });
      }
      return json({ ok: true });
    }
    if (p === '/api/admin/retry' && M === 'POST') {
      await env.DB.prepare("UPDATE orders SET status='writing', err=NULL, lock_until=0 WHERE id=? AND status IN ('writing','error')").bind(body.id).run();
      return json({ ok: true });
    }
    return json({ error: 'topilmadi' }, 404);
  }

  /* --- mijoz --- */
  const user = await userOf(req, env);
  if (!user) return json({ error: 'login' }, 401);
  if (p === '/api/me') {
    ctx.waitUntil(env.DB.prepare('UPDATE users SET last_seen=?, site=1 WHERE id=?').bind(now(), user.id).run());
    if (M === 'POST' && 'notify' in body) await env.DB.prepare('UPDATE users SET notify=? WHERE id=?').bind(body.notify ? 1 : 0, user.id).run();
    if (M === 'POST' && 'alf' in body && (body.alf ? 1 : 0) !== user.alf) ctx.waitUntil(env.DB.prepare('UPDATE users SET alf=? WHERE id=?').bind(body.alf ? 1 : 0, user.id).run());
    const orders = (await env.DB.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY created DESC LIMIT 50').bind(user.id).all()).results.map(o => pub(o));
    return json({ user: { name: user.tg_name, username: user.tg_user, notify: M === 'POST' && 'notify' in body ? !!body.notify : !!user.notify }, orders, free: await freeOk(env, user.id) });
  }
  if (p === '/api/logout' && M === 'POST') {
    await env.DB.prepare('DELETE FROM sessions WHERE token=?').bind((req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')).run();
    return json({ ok: true });
  }
  /* Telegram ilovasida brauzer faylni yuklay olmaydi — fayl bot orqali mijozning chatiga yuboriladi */
  if (p === '/api/tgfile' && M === 'POST') {
    const fd = await req.formData().catch(() => null), f = fd && fd.get('file');
    if (!f || typeof f === 'string' || f.size > 45e6) return json({ error: 'Fayl topilmadi' }, 400);
    const out = new FormData();
    out.append('chat_id', user.tg_id);
    out.append('document', f, String(fd.get('name') || 'fayl').slice(0, 150));
    out.append('caption', '📄 Bitiruv — faylingiz tayyor');
    const r = await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendDocument`, { method: 'POST', body: out }).then(x => x.json()).catch(() => ({}));
    if (r.ok && fd.get('oid')) ctx.waitUntil(askReview(env, String(fd.get('oid')), user.id, 4000));
    return r.ok ? json({ ok: true }) : json({ error: 'Telegram faylni qabul qilmadi' + (r.description ? ': ' + r.description : '') }, 502);
  }
  if (p === '/api/orders' && M === 'POST') {
    const o = { type: body.type, plan: body.plan, adds: Array.isArray(body.adds) ? body.adds : [], promo: String(body.promo || '').toUpperCase() };
    if (!TYPES[o.type] || !PLANS[o.plan]) return json({ error: "Noto'g'ri buyurtma" }, 400);
    const off = JSON.parse((await kvGet(env, 'off')) || '{}');
    if (!planOn(env, o.plan) || off[o.plan]) return json({ error: 'Bu tarif hozir mavjud emas' }, 400);
    const topic = String(body.topic || '').trim().slice(0, 300);
    if (topic.length < 5) return json({ error: 'Mavzuni kiriting' }, 400);
    const params = { bet: String(body.bet || '').slice(0, 4), til: body.til, f: body.f, src: body.src, sl: body.sl, tit: body.tit };
    const pr = o.promo ? await promoOf(env, o.promo) : null;
    if (o.promo && !pr) return json({ error: "Promokod yaroqsiz yoki muddati tugagan" }, 400);
    let free = o.type === 'taqdimot' && o.plan === FREE_PLAN && await freeOk(env, user.id);
    let b = bill(o, pr ? pr.pct : 0, free), id = 'B' + code(7);
    /* To'liq bepul bo'lsa: bitta foydalanuvchiga bir marta (kv qatori bilan qulflanadi) va yozish darhol boshlanadi */
    if (free && b.total === 0) {
      const lk = await env.DB.prepare('INSERT OR IGNORE INTO kv(k,v) VALUES(?,?)').bind('free:' + user.id, id).run();
      if (!lk.meta.changes) { free = false; b = bill(o, pr ? pr.pct : 0, false); }
    }
    const start = free && b.total === 0;
    const ol = outlineOf(o);
    await env.DB.prepare("INSERT INTO orders(id,user_id,type,topic,params,plan,adds,price,bill,status,outline,parts,created,paid_at,code) VALUES(?,?,?,?,?,?,?,?,?,?,?,'[]',?,?,?)")
      .bind(id, user.id, o.type, topic, JSON.stringify(params), o.plan, JSON.stringify(b.ad), b.total, JSON.stringify(b), start ? 'writing' : 'new', JSON.stringify(ol), now(), start ? now() : null, start ? 'FREE' : null).run();
    if (start) {
      ctx.waitUntil(notifyAdmin(env, `🎁 Bepul taqdimot (birinchi buyurtma) ${id}\n«${topic.slice(0, 120)}»\nMijoz: ${who(user)} — yozish boshlandi.`));
      return json({ id, bill: b, pay: PAY, started: true });
    }
    ctx.waitUntil(notifyAdmin(env, `🆕 Yangi buyurtma ${id}\n${TYPES[o.type].name} · ${PLANS[o.plan].name}\n«${topic.slice(0, 120)}»\nSumma: ${fmtSom(b.total)}${b.code ? ' (promokod ' + b.code + ')' : ''}\nMijoz: ${who(user)}\n\nTo'lov kutilmoqda.`));
    return json({ id, bill: b, pay: PAY });
  }
  const m = p.match(/^\/api\/orders\/(B[A-Z0-9]{7})(\/pay|\/work|\/redo|\/cancel|\/got)?$/);
  if (m) {
    const o = await env.DB.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').bind(m[1], user.id).first();
    if (!o) return json({ error: 'Buyurtma topilmadi' }, 404);
    if (m[2] === '/pay' && M === 'POST') {
      if (o.status !== 'new') return json({ ok: true, already: true });
      const c = String(body.code || '').trim().toUpperCase();
      const r = await env.DB.prepare('UPDATE codes SET used=1, order_id=? WHERE code=? AND used=0').bind(o.id, c).run();
      if (!r.meta.changes) {
        const ex = await env.DB.prepare('SELECT used FROM codes WHERE code=?').bind(c).first();
        return json({ error: ex ? 'Bu kod allaqachon ishlatilgan' : 'Bunday kod topilmadi' }, 400);
      }
      await env.DB.prepare("UPDATE orders SET status='writing', code=?, paid_at=? WHERE id=?").bind(c, now(), o.id).run();
      await usePromo(env, o.bill);
      ctx.waitUntil(notifyAdmin(env, `💳 Kod bilan to'landi: ${o.id} (${c})\n«${o.topic.slice(0, 100)}» · ${fmtSom(o.price)}\nMijoz: ${who(user)} — yozish boshlandi.`));
      return json({ ok: true });
    }
    /* Mijoz to'lanmagan buyurtmasini o'zi bekor qiladi (chek yuborilgan bo'lsa — faqat admin orqali) */
    if (m[2] === '/cancel' && M === 'POST') {
      if (o.status !== 'new') return json({ error: o.status === 'cancelled' ? 'Buyurtma allaqachon bekor qilingan' : `To'langan buyurtmani bekor qilish uchun ${PAY.tg} ga yozing` }, 400);
      if (o.receipt_at) return json({ error: `Chek yuborilgan — bekor qilish uchun ${PAY.tg} ga yozing` }, 400);
      const r = await env.DB.prepare("UPDATE orders SET status='cancelled' WHERE id=? AND status='new' AND receipt_at IS NULL").bind(o.id).run();
      if (!r.meta.changes) return json({ error: "Bu buyurtmani hozir bekor qilib bo'lmaydi" }, 400);
      if ((await kvGet(env, 'await:' + user.tg_id)) === o.id) await kvDel(env, 'await:' + user.tg_id);
      ctx.waitUntil(notifyAdmin(env, `↩️ Mijoz buyurtmani bekor qildi: ${o.id}\n«${o.topic.slice(0, 100)}» · ${fmtSom(o.price)}\nMijoz: ${who(user)}`));
      return json({ ok: true });
    }
    /* Mijoz faylni yuklab oldi — bot sharh so'raydi (bir marta) */
    if (m[2] === '/got' && M === 'POST') { if (o.status === 'done') ctx.waitUntil(askReview(env, o.id, user.id, 15000)); return json({ ok: true }); }
    if (m[2] === '/redo' && M === 'POST') {
      const i = Math.floor(+body.i), ol = JSON.parse(o.outline || '[]');
      if (o.status !== 'done' || !ol[i]) return json({ error: "Bu qismni hozir qayta yozib bo'lmaydi" }, 400);
      if ((o.redos || 0) >= REDO_MAX) return json({ error: 'Bepul qayta yozish imkoniyati tugadi' }, 400);
      const r = await env.DB.prepare("UPDATE orders SET status='writing', redo=?, redos=redos+1, lock_until=0, err=NULL WHERE id=? AND status='done' AND redos<?").bind(i, o.id, REDO_MAX).run();
      if (!r.meta.changes) return json({ error: "Bu qismni hozir qayta yozib bo'lmaydi" }, 400);
      return json({ ok: true });
    }
    if (m[2] === '/work' && M === 'POST') {
      if (o.status !== 'writing') return json({ status: o.status });
      const r = await work(env, o.id, 1);
      const n = await env.DB.prepare('SELECT * FROM orders WHERE id=?').bind(o.id).first();
      return json({ result: r, order: pub(n) });
    }
    return json(pub(o, true));
  }
  return json({ error: 'topilmadi' }, 404);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await api(req, env, url, ctx); }
      catch (e) { return json({ error: 'Server xatosi: ' + String(e.message || e).slice(0, 200) }, 500); }
    }
    const img = { '/og.jpg': [ogImg, 'image/jpeg'], '/apple-touch-icon.png': [appleImg, 'image/jpeg'], '/favicon.ico': [favPng, 'image/png'], '/favicon.png': [favPng, 'image/png'] }[url.pathname];
    if (img) return new Response(img[0], { headers: { 'content-type': img[1], 'cache-control': 'public, max-age=86400' } });
    if (url.pathname === '/lib/docx.js' || url.pathname === '/lib/pptx.js')
      return new Response(url.pathname === '/lib/docx.js' ? docxLib : pptxLib, { headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'public, max-age=604800' } });
    return new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
  },
  /* Har daqiqada: to'xtab qolgan yozishlarni davom ettiradi (mijoz sahifani yopgan bo'lsa ham) */
  async scheduled(ev, env, ctx) {
    ctx.waitUntil(castTick(env));
    ctx.waitUntil(remindTick(env));
    ctx.waitUntil(reportTick(env));
    const rows = (await env.DB.prepare("SELECT id FROM orders WHERE status='writing' AND lock_until<? ORDER BY paid_at LIMIT 3").bind(now()).all()).results;
    for (const r of rows) ctx.waitUntil(work(env, r.id, 240000));
  }
};
