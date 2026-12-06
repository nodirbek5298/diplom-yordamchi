/* AI bilan ishlash: tekin Pollinations yoki foydalanuvchining o'z kaliti */
'use strict';

const AI = (() => {
  const KEY = 'aik';
  /* Ro'yxatni olib bo'lmasa ishlatiladigan zaxira nomlar ("-latest" nomlari doim eng yangi modelga ishora qiladi) */
  const GEMINI_FALLBACK = ['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'];
  const GBASE = 'https://generativelanguage.googleapis.com/v1beta/models';
  const GEMINI_IMG_FALLBACK = ['gemini-2.5-flash-image', 'gemini-3-pro-image-preview'];
  let geminiCache = null, gImgCache = null, listCache = null, noThink = false;
  /* Kutish haqida xabar (masalan: «qayta urinish 2/8») — sahifa holat qatorida ko'rsatadi */
  let notify = () => {};
  const onWait = fn => { notify = fn || (() => {}); };
  /* Javob kelmasa, so'rov ms dan keyin to'xtatiladi va qayta urinish bo'ladi (cheksiz kutib qolmaslik uchun) */
  async function tfetch(url, opt, ms) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
    try { return await fetch(url, Object.assign({}, opt, { signal: ac.signal })); }
    catch (e) { throw e.name === 'AbortError' ? new Error(`${Math.round(ms / 1000)} soniyada javob kelmadi`) : e; }
    finally { clearTimeout(t); }
  }
  const ver = n => (n.match(/(\d+(?:\.\d+)?)/) || [0, 0])[1] * 1;

  /* Kalit uchun ochiq modellar nomlari (generateContent qila oladiganlari) */
  async function listModels(key) {
    if (listCache && listCache.key === key) return listCache.p;
    const p = fetch(`${GBASE}?pageSize=200&key=${encodeURIComponent(key)}`)
      .then(r => r.ok ? r.json() : { models: [] })
      .then(j => (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, '')))
      .catch(() => []);
    listCache = { key, p };
    return p;
  }

  /* Matn uchun: Google ro'yxatidagi eng yangi "flash" model */
  async function geminiModels(key) {
    if (geminiCache && geminiCache.key === key) return geminiCache.list.slice();
    const list = (await listModels(key))
      .filter(n => /^gemini-.*flash/.test(n) && !/(image|tts|audio|live|embed|preview|exp|thinking|\d{3}$)/.test(n))
      // yangi versiya oldinda; bir xil versiyada "lite" bo'lmagani oldinda
      .sort((a, b) => ver(b) - ver(a) || /lite/.test(a) - /lite/.test(b));
    geminiCache = { key, list: [...new Set([...list.slice(0, 4), ...GEMINI_FALLBACK])] };
    return geminiCache.list.slice();
  }

  /* Rasm uchun: nomida "image" bor Gemini modellari (flash oldinda, keyin yangisi) */
  async function geminiImageModels(key) {
    if (gImgCache && gImgCache.key === key) return gImgCache.list.slice();
    const list = (await listModels(key))
      .filter(n => /^gemini-.*image/.test(n) && !/(tts|audio|live|embed)/.test(n))
      .sort((a, b) => /pro/.test(a) - /pro/.test(b) || ver(b) - ver(a) || /preview/.test(a) - /preview/.test(b));
    gImgCache = { key, list: [...new Set([...list.slice(0, 3), ...GEMINI_IMG_FALLBACK])] };
    return gImgCache.list.slice();
  }

  /* Gemini bilan rasm chizish. Natija: data-URL. ratio: "3:4", "16:9"... */
  async function image(prompt, ratio) {
    const s = getKey();
    if (s.p !== 'gemini' || !s.k) throw new Error('Gemini kaliti yo\'q');
    const models = await geminiImageModels(s.k);
    let last = '', noCfg = false;
    for (let i = 0; i < 6 && models.length; i++) {
      const m = models[0];
      const gc = { responseModalities: ['TEXT', 'IMAGE'] };
      if (!noCfg) gc.imageConfig = { aspectRatio: ratio };
      let r;
      try {
        await online();
        r = await tfetch(`${GBASE}/${m}:generateContent?key=${encodeURIComponent(s.k)}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: gc })
        }, 120000);
      } catch (e) { last = String(e.message); await sleep(2000); continue; }
      if (r.ok) {
        const j = await r.json();
        const p = ((j.candidates && j.candidates[0] && j.candidates[0].content || {}).parts || []).find(x => x.inlineData || x.inline_data);
        if (p) { const d = p.inlineData || p.inline_data; return `data:${d.mimeType || d.mime_type || 'image/png'};base64,${d.data}`; }
        last = 'rasm qaytmadi';
        continue;
      }
      const msg = (await r.text()).slice(0, 300);
      last = r.status + ': ' + msg;
      if (r.status === 400 && !noCfg && /imageConfig|aspect/i.test(msg)) { noCfg = true; i--; continue; } // eski model o'lcham sozlamasini bilmaydi
      if (r.status === 404 || r.status === 400) { models.shift(); gImgCache.list = gImgCache.list.filter(x => x !== m); noCfg = false; continue; }
      if (r.status === 429) {
        // "limit: 0" — tekin kalitda rasm chizish umuman yo'q; qayta urinish befoyda
        if (/limit:\s*0\b|free_tier|billing/i.test(msg)) throw new Error('kalitingizning tekin limitida rasm chizish yo\'q (Google billing kerak)');
        await sleep(6000); continue;
      }
      if (r.status >= 500) { await sleep(3000); continue; }
      throw new Error(last); // 401/403 — kalit xatosi
    }
    throw new Error(last || 'rasm modeli topilmadi');
  }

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
        models: () => geminiModels(key),
        url: (i, m) => `${GBASE}/${m}:generateContent?key=${encodeURIComponent(key)}`, h,
        // «O'ylash» qisqartiriladi: javob ancha tezroq keladi
        body: { systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }], ...(noThink ? {} : { generationConfig: { thinkingConfig: { thinkingBudget: 512 } } }) },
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
    const models = rq.models ? await rq.models() : [null];
    let last = '';
    for (let i = 0; i < tries; i++) {
      if (!models.length) break;
      const m = models[i % models.length];
      try {
        await online();
        if (i) notify(`qayta urinish ${i + 1}/${tries}${last ? ': ' + last.slice(0, 60) : ''}`);
        const r = await tfetch(rq.url(i, m), { method: 'POST', headers: rq.h, body: JSON.stringify(rq.body) }, 150000);
        if (r.ok) { const t = rq.get(await r.json()); if (t && t.trim()) return t; last = "bo'sh javob"; }
        else {
          const msg = r.status + ': ' + (await r.text()).slice(0, 220);
          // model «o'ylash» sozlamasini qabul qilmasa — sozlamasiz qayta yuboramiz
          if (r.status === 400 && rq.body.generationConfig && /thinking/i.test(msg)) { noThink = true; delete rq.body.generationConfig; i--; continue; }
          // 404 — bu model yopilgan: ro'yxatdan chiqarib, keyingisiga o'tamiz (asl xatoni yashirmaymiz)
          if (r.status === 404 && m) {
            models.splice(models.indexOf(m), 1);
            if (geminiCache) geminiCache.list = geminiCache.list.filter(x => x !== m);
            if (!last) last = msg;
            i--; // ro'yxat qisqardi: shu o'rindagi keyingi modelni sinaymiz (urinish sarflanmaydi)
            continue;
          }
          last = msg;
          // 401/403/400 — kalit yoki so'rov xatosi, qayta urinish foydasiz
          if (r.status !== 429 && r.status < 500) throw new Error(`Kalit xatosi (${last})`);
        }
      } catch (e) {
        if (/Kalit xatosi/.test(e.message)) throw e;
        last = String(e.message) || last;
      }
      await sleep(rq.tries ? 2000 : 3000 * (i + 1));
    }
    throw new Error(`${s.p} javob bermadi (${last}). Kalitni o'chirib (⚙), tekin AI bilan urinib ko'ring.`);
  }

  async function viaFree(sys, prompt) {
    for (let i = 0; i < 6; i++) {
      try {
        await online();
        if (i) notify(`qayta urinish ${i + 1}/6`);
        const r = await tfetch('https://text.pollinations.ai/', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'openai', messages: [{ role: 'system', content: sys }, { role: 'user', content: prompt }] })
        }, 120000);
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

  const canImage = () => { const s = getKey(); return s.p === 'gemini' && !!s.k; };

  return { ask, image, canImage, getKey, saveKey, delKey, onWait };
})();
