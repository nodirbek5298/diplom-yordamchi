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
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: "Bir jumlada o'zbek tilida salom ayt va diplom ishi nima ekanini tushuntir." }] }] })
      });
      const j = await r.json().catch(() => ({}));
      const text = j.candidates && j.candidates[0] && j.candidates[0].content.parts.map(x => x.text || '').join('');
      return new Response(JSON.stringify({ ok: r.ok && !!text, status: r.status, javob: text || null, xato: j.error && j.error.message || null }, null, 2), { headers: { 'content-type': 'application/json; charset=utf-8' } });
    }
    return new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
};
