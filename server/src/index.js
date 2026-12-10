/* Bitiruv — pullik sayt serveri (Cloudflare Worker + D1)
   Maxfiy qiymatlar (Cloudflare → Settings → Variables and Secrets):
   TG_TOKEN, GEMINI_KEY, ADMIN_PASS, (keyin) CLAUDE_KEY, OPENAI_KEY */
import page from '../public/index.html';
import docxLib from '../public/lib/docx.txt';
import pptxLib from '../public/lib/pptx.txt';

const BOT = 'bitiruv_uz_bot';
const PAY = { card: '9860 3501 4105 2687', owner: 'Qalandarov Nodir', tg: '@nodir691' };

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
const PROMOS = { TALABA10: .1, DOST10: .1 };
const LANGS = { "O'zbek": "o'zbek tilida (lotin yozuvida)", 'Ўзбек (кирилл)': "o'zbek tilida, kirill yozuvida", Rus: 'rus tilida', Ingliz: 'ingliz tilida' };
const r1k = n => Math.round(n / 1000) * 1000;

function bill(o) {
  const t = TYPES[o.type], p = PLANS[o.plan];
  const base = Math.max(9000, r1k(p.price * t.k));
  const ad = (o.adds || []).filter(a => ADDS[a] && (t.slides ? a !== 'slayd' : (t.defense || a === 'slayd')));
  const adSum = ad.reduce((s, a) => s + ADDS[a].price, 0);
  const pack = t.defense && ad.length === 3 ? r1k(adSum * .2) : 0;
  const promo = PROMOS[o.promo] ? r1k((base + adSum - pack) * PROMOS[o.promo]) : 0;
  return { base, ad, adSum, pack, promo, total: base + adSum - pack - promo };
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
const kvSet = (env, k, v) => env.DB.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, String(v)).run();

/* ---------- Telegram ---------- */
async function tg(env, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return r.json().catch(() => ({}));
}
const hookSecret = env => sha('hook:' + env.TG_TOKEN).then(h => h.slice(0, 40));
async function ensureHook(env, origin) {
  if ((await kvGet(env, 'hook')) === origin) return;
  const r = await tg(env, 'setWebhook', { url: origin + '/api/tg/hook', secret_token: await hookSecret(env), allowed_updates: ['message'] });
  if (r.ok) { await kvSet(env, 'hook', origin); await kvSet(env, 'origin', origin); }
}
async function onTelegram(req, env, u) {
  if (req.headers.get('x-telegram-bot-api-secret-token') !== await hookSecret(env)) return new Response('no', { status: 403 });
  const m = u.message;
  if (!m || !m.from || !m.text) return new Response('ok');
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
  if (/^\/start/.test(m.text)) {
    await env.DB.prepare('INSERT INTO users(tg_id,tg_name,tg_user,created,last_seen,site) VALUES(?,?,?,?,?,0) ON CONFLICT(tg_id) DO UPDATE SET tg_name=excluded.tg_name, tg_user=excluded.tg_user, last_seen=excluded.last_seen')
      .bind(String(from.id), name, from.username || '', now(), now()).run();
    await tg(env, 'sendMessage', { chat_id: chat, text: "Assalomu alaykum! 👋\n\nBitiruv — diplom, kurs ishi, referat va taqdimotlarni AI yordamida tayyorlaymiz.\n\n• Saytda «Telegram orqali kirish» ni bossangiz, shu bot orqali kabinetga kirasiz.\n• Ishingiz tayyor bo'lganda shu yerga xabar keladi.", reply_markup: go });
  }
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
        const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': env.CLAUDE_KEY, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: env.CLAUDE_MODEL || 'claude-sonnet-5-5', max_tokens: maxTok, system: sys, messages: [{ role: 'user', content: prompt }] }), signal: AbortSignal.timeout(170000) });
        const j = await r.json().catch(() => ({}));
        const text = (j.content || []).map(x => x.text || '').join('').trim();
        if (r.ok && text) return { text, cost: ((j.usage?.input_tokens || 0) * 3 + (j.usage?.output_tokens || 0) * 15) / 1e6 };
        errs.push(`claude ${r.status} ${(j.error?.message || '').slice(0, 90)}`);
        if (r.status === 401 || r.status === 403) break;
      } else {
        const r = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.OPENAI_KEY }, body: JSON.stringify({ model: env.OPENAI_MODEL || 'gpt-5', messages: [{ role: 'system', content: sys }, { role: 'user', content: prompt }] }), signal: AbortSignal.timeout(170000) });
        const j = await r.json().catch(() => ({}));
        const text = (j.choices?.[0]?.message?.content || '').trim();
        if (r.ok && text) return { text, cost: ((j.usage?.prompt_tokens || 0) * 1.25 + (j.usage?.completion_tokens || 0) * 10) / 1e6 };
        errs.push(`openai ${r.status} ${(j.error?.message || '').slice(0, 90)}`);
        if (r.status === 401 || r.status === 403) break;
      }
    } catch (e) { errs.push(String(e.message || e).slice(0, 90)); }
    await new Promise(z => setTimeout(z, 1500 * (i + 1)));
  }
  throw new Error(errs.slice(-3).join(' | ') || 'AI javob bermadi');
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
  const n = it.k === 'slides' ? +o.pages || 12 : 12, sl = P.sl || {};
  return head + (body ? `\nIsh mazmuni:\n${body}\n` : '') + `\n${n} ta slayddan iborat taqdimot tuz. Faqat JSON qaytar, boshqa hech narsa yozma: [{"t":"slayd sarlavhasi","b":["3–5 ta qisqa punkt"],"n":"${sl.notes === "Yo'q" ? '' : 'shu slayd uchun 2–3 jumlali nutq izohi'}"}]. 1-slayd — mavzu nomi (b ichida talaba va rahbar o'rni), ikkinchisi — reja, oxirgisi — «E'tiboringiz uchun rahmat!»${sl.ref === "Yo'q" ? '' : ", undan oldingisi — asosiy manbalar"}. Raqamli ma'lumotlarni ham qo'sh.`;
}

async function work(env, id, budget) {
  const t0 = now();
  const lock = await env.DB.prepare("UPDATE orders SET lock_until=? WHERE id=? AND status='writing' AND lock_until<?").bind(t0 + 200000, id, t0).run();
  if (!lock.meta.changes) return 'busy';
  try {
    for (let first = true; first || now() - t0 < budget; first = false) {
      const row = await env.DB.prepare('SELECT * FROM orders WHERE id=?').bind(id).first();
      const o = { ...row, params: JSON.parse(row.params || '{}'), adds: JSON.parse(row.adds || '[]'), outline: JSON.parse(row.outline || '[]'), pages: JSON.parse(row.params || '{}').bet };
      const parts = JSON.parse(row.parts || '[]');
      if (o.step >= o.outline.length) {
        const fin = await env.DB.prepare("UPDATE orders SET status='done', done_at=?, lock_until=0 WHERE id=? AND status='writing'").bind(now(), id).run();
        if (!fin.meta.changes) return 'stopped';
        const u = await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(o.user_id).first();
        const origin = (await kvGet(env, 'origin')) || '';
        if (u && u.notify && env.TG_TOKEN) await tg(env, 'sendMessage', { chat_id: u.tg_id, text: `🎉 «${o.topic.slice(0, 80)}» — ${TYPES[o.type].name.toLowerCase()}ingiz tayyor!\n\nFayllarni kabinetdan yuklab oling. Topshirishdan oldin matnni o'qib chiqing va manbalarni tekshiring.`, reply_markup: { inline_keyboard: [[{ text: '📂 Kabinetni ochish', url: origin + '/?o=' + id }]] } });
        return 'done';
      }
      if (row.status !== 'writing') return 'stopped';
      const lang = LANGS[o.params.til] || LANGS["O'zbek"], it = o.outline[o.step];
      const r = await ai(env, o.plan, SYS(lang), promptOf(o, o.step, parts), it.k === 'slides' || it.k === 'slayd' ? 6000 : 8192);
      let text = r.text;
      if (it.k === 'slides' || it.k === 'slayd') {
        const m = text.replace(/```json|```/g, '').match(/\[[\s\S]*\]/);
        try { text = JSON.parse(m[0]); } catch { throw new Error('slaydlar JSON emas'); }
      } else text = text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,2}(?!#)\s*/gm, '## ').replace(/^#{3,}\s*/gm, '## ').replace(/^\*\s+/gm, '— ');
      parts[o.step] = text;
      await env.DB.prepare('UPDATE orders SET parts=?, step=step+1, cost=cost+?, err=NULL, lock_until=? WHERE id=?').bind(JSON.stringify(parts), r.cost, now() + 200000, id).run();
    }
    return 'more';
  } catch (e) {
    await env.DB.prepare('UPDATE orders SET err=? WHERE id=?').bind(String(e.message || e).slice(0, 300), id).run();
    return 'error';
  } finally {
    await env.DB.prepare('UPDATE orders SET lock_until=0 WHERE id=? AND status=?').bind(id, 'writing').run();
  }
}

const pub = (o, full) => {
  const out = { id: o.id, type: o.type, typeName: TYPES[o.type]?.name, topic: o.topic, plan: o.plan, adds: JSON.parse(o.adds || '[]'), price: o.price, bill: JSON.parse(o.bill || '{}'), status: o.status, step: o.step, outline: JSON.parse(o.outline || '[]'), err: o.err, created: o.created, done_at: o.done_at, params: JSON.parse(o.params || '{}') };
  if (full) out.parts = JSON.parse(o.parts || '[]');
  return out;
};

/* ---------- API ---------- */
async function api(req, env, url, ctx) {
  const p = url.pathname, M = req.method, origin = url.origin;
  const body = M === 'POST' ? await req.json().catch(() => ({})) : {};

  if (p === '/api/tg/hook') return onTelegram(req, env, body);
  if (p === '/api/tg/info') { const r = await tg(env, 'getWebhookInfo', {}); const x = r.result || {}; return json({ ok: r.ok, url: x.url, pending: x.pending_update_count, err: x.last_error_message, errAt: x.last_error_date, ip: x.ip_address }); }
  if (p === '/api/config') { const off = JSON.parse((await kvGet(env, 'off')) || '{}'); return json({ bot: BOT, pay: PAY, plans: Object.fromEntries(Object.keys(PLANS).map(k => [k, planOn(env, k) && !off[k]])) }); }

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
    if (p === '/api/admin/stats') {
      const orders = (await env.DB.prepare('SELECT o.*, u.tg_user, u.tg_name FROM orders o LEFT JOIN users u ON u.id=o.user_id ORDER BY o.created DESC LIMIT 200').all()).results;
      const codes = (await env.DB.prepare('SELECT * FROM codes ORDER BY created DESC LIMIT 60').all()).results;
      const people = (await env.DB.prepare("SELECT u.id, u.tg_name, u.tg_user, u.created, u.last_seen, u.site, COUNT(o.id) n, SUM(CASE WHEN o.paid_at IS NOT NULL THEN 1 ELSE 0 END) paid, SUM(CASE WHEN o.paid_at IS NOT NULL AND o.status!='cancelled' THEN o.price ELSE 0 END) sum FROM users u LEFT JOIN orders o ON o.user_id=u.id WHERE u.tg_id NOT LIKE 'test%' GROUP BY u.id ORDER BY COALESCE(u.last_seen,u.created) DESC LIMIT 500").all()).results;
      const users = people.length;
      const off = JSON.parse((await kvGet(env, 'off')) || '{}');
      const from = +(await kvGet(env, 'statsFrom') || 0);
      return json({ from, people, orders: orders.map(o => ({ ...pub(o), user: o.tg_user ? '@' + o.tg_user : o.tg_name, cost: o.cost, paid_at: o.paid_at })), codes, users, plans: Object.fromEntries(Object.keys(PLANS).map(k => [k, { key: planOn(env, k), on: !off[k], ai: PLANS[k].ai }])) });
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
    if (p === '/api/admin/reset' && M === 'POST') { await kvSet(env, 'statsFrom', now()); return json({ ok: true }); }
    if (p === '/api/admin/order' && M === 'POST') {
      const id = String(body.id || ''), a = body.act;
      const q = {
        pause: "UPDATE orders SET status='paused' WHERE id=? AND status='writing'",
        resume: "UPDATE orders SET status='writing', err=NULL, lock_until=0 WHERE id=? AND status='paused'",
        cancel: "UPDATE orders SET status='cancelled', lock_until=0 WHERE id=? AND status IN ('new','writing','paused')",
        restart: "UPDATE orders SET status='writing', step=0, parts='[]', err=NULL, lock_until=0, done_at=NULL WHERE id=? AND status IN ('writing','paused','cancelled','done') AND paid_at IS NOT NULL",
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
    const orders = (await env.DB.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY created DESC LIMIT 50').bind(user.id).all()).results.map(o => pub(o));
    return json({ user: { name: user.tg_name, username: user.tg_user, notify: M === 'POST' && 'notify' in body ? !!body.notify : !!user.notify }, orders });
  }
  if (p === '/api/logout' && M === 'POST') {
    await env.DB.prepare('DELETE FROM sessions WHERE token=?').bind((req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')).run();
    return json({ ok: true });
  }
  if (p === '/api/orders' && M === 'POST') {
    const o = { type: body.type, plan: body.plan, adds: Array.isArray(body.adds) ? body.adds : [], promo: String(body.promo || '').toUpperCase() };
    if (!TYPES[o.type] || !PLANS[o.plan]) return json({ error: "Noto'g'ri buyurtma" }, 400);
    const off = JSON.parse((await kvGet(env, 'off')) || '{}');
    if (!planOn(env, o.plan) || off[o.plan]) return json({ error: 'Bu tarif hozir mavjud emas' }, 400);
    const topic = String(body.topic || '').trim().slice(0, 300);
    if (topic.length < 5) return json({ error: 'Mavzuni kiriting' }, 400);
    const params = { bet: String(body.bet || '').slice(0, 4), til: body.til, f: body.f, src: body.src, sl: body.sl, tit: body.tit };
    const b = bill(o), id = 'B' + code(7);
    const ol = outlineOf(o);
    await env.DB.prepare("INSERT INTO orders(id,user_id,type,topic,params,plan,adds,price,bill,status,outline,parts,created) VALUES(?,?,?,?,?,?,?,?,?,'new',?,'[]',?)")
      .bind(id, user.id, o.type, topic, JSON.stringify(params), o.plan, JSON.stringify(b.ad), b.total, JSON.stringify(b), JSON.stringify(ol), now()).run();
    return json({ id, bill: b, pay: PAY });
  }
  const m = p.match(/^\/api\/orders\/(B[A-Z0-9]{7})(\/pay|\/work)?$/);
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
    if (url.pathname === '/lib/docx.js' || url.pathname === '/lib/pptx.js')
      return new Response(url.pathname === '/lib/docx.js' ? docxLib : pptxLib, { headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'public, max-age=604800' } });
    return new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
  },
  /* Har daqiqada: to'xtab qolgan yozishlarni davom ettiradi (mijoz sahifani yopgan bo'lsa ham) */
  async scheduled(ev, env, ctx) {
    const rows = (await env.DB.prepare("SELECT id FROM orders WHERE status='writing' AND lock_until<? ORDER BY paid_at LIMIT 3").bind(now()).all()).results;
    for (const r of rows) ctx.waitUntil(work(env, r.id, 240000));
  }
};
