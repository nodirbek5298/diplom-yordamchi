import page from '../public/index.html';
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/api/ping') return Response.json({ ok: true, time: new Date().toISOString() });
    if (url.pathname === '/api/bot-check') {
      if (!env.TG_TOKEN) return Response.json({ ok: false, error: 'TG_TOKEN yo\'q' });
      const r = await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/getMe`).then(r => r.json());
      return Response.json({ ok: r.ok, username: r.result && r.result.username, name: r.result && r.result.first_name });
    }
    if (url.pathname === '/api/ai-check') {
      if (!env.GEMINI_KEY) return Response.json({ ok: false, error: "GEMINI_KEY yo'q" });
      const out = await gemini(env, "Bir jumlada o'zbek tilida salom ayt va diplom ishi nima ekanini tushuntir.");
      return new Response(JSON.stringify(out, null, 2), { headers: { 'content-type': 'application/json; charset=utf-8' } });
    }
    return new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
};

/* Band bo'lsa (503/429/500) — boshqa modelga o'tib, qayta urinadi */
const MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'];
async function gemini(env, prompt) {
  const urin = [];
  for (let i = 0; i < 8; i++) {
    const m = MODELS[i % MODELS.length];
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }] })
    }).catch(e => ({ ok: false, status: 0, json: async () => ({ error: { message: String(e) } }) }));
    const j = await r.json().catch(() => ({}));
    const text = j.candidates && j.candidates[0] && (j.candidates[0].content || {}).parts && j.candidates[0].content.parts.map(x => x.text || '').join('');
    if (r.ok && text) return { ok: true, model: m, urinishlar: urin.length + 1, javob: text };
    urin.push(`${m}: ${r.status} ${(j.error && j.error.message || '').slice(0, 80)}`);
    if ([400, 401, 403].includes(r.status) && !/model/i.test(j.error && j.error.message || '')) break; // kalit xatosi
    await new Promise(z => setTimeout(z, 800 * (i + 1)));
  }
  return { ok: false, urinishlar: urin };
}
