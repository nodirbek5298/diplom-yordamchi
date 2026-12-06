/* AI bilan ishlash: tekin Pollinations yoki foydalanuvchining o'z kaliti */
'use strict';

const AI = (() => {
  const KEY = 'aik';
  const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest', 'gemini-2.5-flash-lite'];

  const getKey = () => store.get(KEY, {});
  const saveKey = (p, k) => store.set(KEY, { p, k });
  const delKey = () => store.del(KEY);

  /* Internet uzilsa, qaytguncha (ko'pi bilan 1 daqiqa) kutadi */
  const online = () => navigator.onLine ? Promise.resolve()
    : new Promise(r => { addEventListener('online', r, { once: true }); setTimeout(r, 60000); });

  function request(provider, key, sys, prompt) {
    const h = { 'Content-Type': 'application/json' };
    if (provider === 'openai') {
      h.Authorization = 'Bearer ' + key;
      return {
        url: () => 'https://api.openai.com/v1/chat/completions', h,
        body: { model: 'gpt-4o-mini', messages: [{ role: 'system', content: sys }, { role: 'user', content: prompt }] },
        get: j => j.choices[0].message.content
      };
    }
    if (provider === 'gemini') {
      return {
        url: i => `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODELS[i % GEMINI_MODELS.length]}:generateContent?key=${encodeURIComponent(key)}`, h,
        body: { systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }] },
        get: j => j.candidates[0].content.parts.map(x => x.text || '').join(''),
        tries: 8
      };
    }
    h['x-api-key'] = key;
    h['anthropic-version'] = '2023-06-01';
    h['anthropic-dangerous-direct-browser-access'] = 'true';
    return {
      url: () => 'https://api.anthropic.com/v1/messages', h,
      body: { model: 'claude-haiku-5-5', max_tokens: 4000, system: sys, messages: [{ role: 'user', content: prompt }] },
      get: j => j.content.map(x => x.text || '').join('')
    };
  }

  async function viaKey(sys, prompt, s) {
    const rq = request(s.p, s.k, sys, prompt), tries = rq.tries || 4;
    let last = '';
    for (let i = 0; i < tries; i++) {
      try {
        await online();
        const r = await fetch(rq.url(i), { method: 'POST', headers: rq.h, body: JSON.stringify(rq.body) });
        if (r.ok) { const t = rq.get(await r.json()); if (t && t.trim()) return t; last = "bo'sh javob"; }
        else {
          last = r.status + ': ' + (await r.text()).slice(0, 220);
          // 401/403/400 — kalit yoki so'rov xatosi, qayta urinish foydasiz
          if (r.status !== 429 && r.status !== 404 && r.status < 500) throw new Error(`Kalit xatosi (${last})`);
        }
      } catch (e) {
        if (/Kalit xatosi/.test(e.message)) throw e;
        last = last || String(e.message);
      }
      await sleep(rq.tries ? 2000 : 3000 * (i + 1));
    }
    throw new Error(`${s.p} javob bermadi (${last}). Kalitni o'chirib (⚙), tekin AI bilan urinib ko'ring.`);
  }

  async function viaFree(sys, prompt) {
    for (let i = 0; i < 6; i++) {
      try {
        await online();
        const r = await fetch('https://text.pollinations.ai/', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'openai', messages: [{ role: 'system', content: sys }, { role: 'user', content: prompt }] })
        });
        if (r.ok) {
          const t = (await r.text()).trim();
          // Xizmat ba'zan 200 bilan xato JSON qaytaradi — uni matn deb olmaymiz
          const isErr = /^\{[\s\S]*"error"/.test(t) || /^<!doctype|^<html/i.test(t);
          if (t.length > 40 && !isErr) return t;
        }
      } catch (e) { /* tarmoq xatosi — qayta urinamiz */ }
      await sleep(2500 * (i + 1));
    }
    throw new Error(`Tekin AI javob bermadi. «Davom ettirish»ni bosing yoki ⚙ orqali o'z kalitingizni kiriting.`);
  }

  /* opts: { lang: 0..3, extra: foydalanuvchi talablari } */
  function ask(prompt, opts = {}) {
    const sys = `Sen tajribali akademik yozuvchisan. Faqat so'ralgan matnni yoz: sarlavha, markdown belgilari (#, *, **), kirish so'zlari va izohlarsiz. Matn ilmiy uslubda, ${LANG.ai[opts.lang || 0]} bo'lsin.` +
      (opts.extra ? ` Foydalanuvchining talab va ma'lumotlarini albatta bajar va matnda ishlat: ${opts.extra}` : '');
    const s = getKey();
    return s.k ? viaKey(sys, prompt, s) : viaFree(sys, prompt);
  }

  return { ask, getKey, saveKey, delKey };
})();
