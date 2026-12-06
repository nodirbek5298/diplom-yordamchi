/* Taqdimot: AI bilan dizaynli slaydlar, rasmlar, tahrirlash va PowerPoint / PDF ga saqlash.
   Har bir slayd bitta "chizma" (elementlar ro'yxati, dyuymlarda) sifatida quriladi:
   sahifadagi ko'rinish ham, PowerPoint fayli ham shu chizmadan olinadi, shuning uchun ikkalasi bir xil. */
'use strict';

(() => {
  const K = 'tq1';
  const PPTX_CDN = [
    'https://cdn.jsdelivr.net/npm/pptxgenjs@4.0.1/dist/pptxgen.bundle.js',
    'https://unpkg.com/pptxgenjs@4.0.1/dist/pptxgen.bundle.js'
  ];
  /* Mavzular: fon (2 rangli gradient), sarlavha, matn, 2 ta urg'u, kartochka, urg'u ustidagi matn */
  const THEMES = {
    lojuvard: { dark: 1, bg: '0B1E4B', bg2: '1A3F96', tc: 'FFFFFF', fg: 'DCE6FF', ac: '2DD4BF', ac2: 'FB7185', card: '16357F', on: '0B1E4B' },
    oq:       { dark: 0, bg: 'FFFFFF', bg2: 'E6EDFF', tc: '0F1E4A', fg: '334155', ac: '1E40AF', ac2: '0D9488', card: 'FFFFFF', on: 'FFFFFF' },
    firuza:   { dark: 1, bg: '073B3A', bg2: '0F766E', tc: 'FFFFFF', fg: 'DDFBF6', ac: 'FCD34D', ac2: 'FB7185', card: '0B5552', on: '073B3A' },
    anor:     { dark: 0, bg: 'FFF8F6', bg2: 'FFE0E6', tc: '7F1D3A', fg: '4A2430', ac: 'E11D48', ac2: '0F766E', card: 'FFFFFF', on: 'FFFFFF' },
    tun:      { dark: 1, bg: '0A0A12', bg2: '231C38', tc: 'F6C453', fg: 'E5E7EB', ac: 'F6C453', ac2: '60A5FA', card: '1B1A2B', on: '0A0A12' },
    binafsha: { dark: 1, bg: '250B57', bg2: '5B21B6', tc: 'FFFFFF', fg: 'EDE9FE', ac: 'F0ABFC', ac2: 'FBBF24', card: '35147A', on: '250B57' }
  };
  const OLD_THEME = { naqsh: 'lojuvard', qogoz: 'anor', yashil: 'firuza' };
  const LAYOUTS = { auto: 'Avto tartib', 'img-r': "Rasm o'ngda", 'img-l': 'Rasm chapda', cards: 'Kartochkalar', steps: 'Bosqichlar', stat: 'Katta raqam', list: "Ro'yxat" };
  const FORM = { mavzu: 'tqMavzu', n: 'tqN', tur: 'tqTur', baj: 'tqBaj', rah: 'tqRah', uni: 'tqUni', sh: 'tqSh', extra: 'tqExtra', img: 'tqImg' };

  let S = store.get(K, null) || {};
  S = Object.assign({ f: {}, lg: 0, theme: 'lojuvard', slides: [], ctx: '', cover: { r: '', seed: 1, own: '' }, agenda: true }, S);
  S.theme = OLD_THEME[S.theme] || S.theme;
  if (!THEMES[S.theme]) S.theme = 'lojuvard';
  let busy = false, fileTarget = null;

  const save = () => { if (!store.set(K, S)) status(`⚠ Brauzer xotirasi to'ldi: yuklangan rasmlar juda ko'p yoki katta.`); };
  const status = m => $('tqStatus').textContent = m;
  const seed = () => Math.floor(Math.random() * 1e6);
  const imgsOn = () => S.f.img !== '0';
  function readForm() { Object.entries(FORM).forEach(([k, id]) => S.f[k] = $(id).value); }
  function fillForm() { Object.entries(FORM).forEach(([k, id]) => { if (S.f[k] != null && S.f[k] !== '') $(id).value = S.f[k]; }); }

  /* ---------- Rasmlar ---------- */
  /* Rasm manbai: o'z rasmi, Gemini (kalit bo'lsa) yoki Wikimedia Commons'dagi erkin fotosuratlar */
  let gemOff = '';
  const gemOn = () => !gemOff && AI.canImage();
  const spec = (own, r, sd, ratio) => own ? { url: own } : gemOn() ? { g: [r, sd, ratio] } : { w: [r, sd] };
  const slideImg = s => spec(s.own, s.r || s.t, s.seed, '3:4');
  const coverImg = () => spec(S.cover.own, S.cover.r || S.f.mavzu, S.cover.seed, '16:9');

  /* Wikimedia Commons: kalitsiz, tekin, erkin litsenziyali fotosuratlar */
  const STOP = new Set('photo photograph image picture professional quality high clean composition illustration concept background modern the and with for from into about over under showing their its'.split(' '));
  const WQ = {};
  function wikiList(q) {
    return WQ[q] || (WQ[q] = (async () => {
      const words = String(q).replace(/[^A-Za-z0-9\s-]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w.toLowerCase()));
      const tries = [...new Set([words.slice(0, 4), words.slice(0, 3), words.slice(0, 2), words.slice(0, 1)].filter(a => a.length).map(a => a.join(' ')))];
      for (const t of tries) {
        const u = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=40' +
          `&gsrsearch=${encodeURIComponent(t + ' filetype:bitmap')}&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=1200`;
        try {
          const j = await (await fetch(u)).json();
          const L = Object.values((j.query && j.query.pages) || {}).sort((a, b) => a.index - b.index)
            .map(p => p.imageinfo && p.imageinfo[0])
            .filter(i => i && i.mime === 'image/jpeg' && i.width >= 900 && i.height >= 500 && i.thumburl)
            .map(i => i.thumburl);
          if (L.length >= 2) return L;
        } catch (e) { /* tarmoq xatosi — keyingi so'rov */ }
      }
      return [];
    })().then(L => { if (!L.length) delete WQ[q]; return L; }));
  }
  const usedW = new Map(); // bir xil rasm ikki slaydga tushmasin
  async function wikiSrc(q, sd) {
    const L = await wikiList(q), key = `${q}|${sd}`;
    if (!L.length) throw new Error('rasm topilmadi');
    if (usedW.has(key)) return usedW.get(key);
    const taken = new Set(usedW.values());
    for (let j = 0; j < L.length; j++) {
      const u = L[(sd + j) % L.length];
      if (!taken.has(u) || j === L.length - 1) { usedW.set(key, u); return u; }
    }
  }
  const hasCoverImg = () => imgsOn() || !!S.cover.own;

  /* Gemini rasmlari brauzerning IndexedDB xotirasida saqlanadi (localStorage uchun juda katta) */
  const IDB = (() => {
    let dbp;
    const db = () => dbp || (dbp = new Promise((ok, no) => {
      const r = indexedDB.open('bitiruv', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('img');
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    }));
    const tx = (mode, fn) => db().then(d => new Promise((ok, no) => {
      const t = d.transaction('img', mode), rq = fn(t.objectStore('img'));
      t.oncomplete = () => ok(rq.result); t.onerror = () => no(t.error);
    }));
    return { get: k => tx('readonly', s => s.get(k)).catch(() => undefined), set: (k, v) => tx('readwrite', s => s.put(v, k)).catch(() => {}) };
  })();
  /* Bir vaqtda ko'pi bilan 2 ta rasm so'raladi */
  let running = 0; const waiting = [];
  const queue = fn => new Promise((ok, no) => {
    const go = () => { running++; fn().then(ok, no).finally(() => { running--; if (waiting.length) waiting.shift()(); }); };
    running < 2 ? go() : waiting.push(go);
  });
  function toJpeg(src, max) {
    return new Promise((ok, no) => {
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        ok(c.toDataURL('image/jpeg', .85));
      };
      im.onerror = no; im.src = src;
    });
  }
  const GP = {};
  function gemSrc(r, sd, ratio) {
    const k = `g|${ratio}|${sd}|${r}`;
    return GP[k] || (GP[k] = (async () => {
      const hit = await IDB.get(k); if (hit) return hit;
      const raw = await queue(() => AI.image(`${r}. Topic: ${S.f.mavzu}. Professional high quality photo, clean composition, no text, no letters, no watermark.`, ratio));
      const d = await toJpeg(raw, 1280);
      await IDB.set(k, d);
      return d;
    })().catch(e => { delete GP[k]; throw e; }));
  }
  const srcOf = sp => sp.url ? Promise.resolve(sp.url) : sp.g ? gemSrc(...sp.g) : wikiSrc(...sp.w);
  function gemFail(e) {
    if (gemOff) return;
    gemOff = e.message || 'xato';
    status(`⚠ Gemini rasm chiza olmadi (${gemOff}). O'rniga Wikimedia fotosuratlari qo'yildi.`);
    render();
  }
  /* Ekrandagi rasmlarni (Gemini yoki Wikimedia) olib, tayyor bo'lgach joyiga qo'yish */
  function hydrate() {
    $$('#slides img[data-sp]').forEach(im => {
      const sp = JSON.parse(im.dataset.sp);
      im.removeAttribute('data-sp');
      const box = im.parentNode;
      im.onload = () => box.classList.remove('wait');
      im.onerror = () => { box.classList.remove('wait'); box.classList.add('noimg'); };
      srcOf(sp).then(d => { im.src = d; }).catch(e => {
        if (sp.g) gemFail(e);
        else { box.classList.remove('wait'); box.classList.add('noimg'); }
      });
    });
  }

  /* Yuklangan rasmni kichraytirib saqlash (brauzer xotirasi cheklangan) */
  function shrink(file) {
    return new Promise((ok, no) => {
      const rd = new FileReader();
      rd.onload = () => {
        const im = new Image();
        im.onload = () => {
          const k = Math.min(1, 1400 / Math.max(im.width, im.height));
          const c = document.createElement('canvas');
          c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
          ok(c.toDataURL('image/jpeg', .82));
        };
        im.onerror = no; im.src = rd.result;
      };
      rd.onerror = no; rd.readAsDataURL(file);
    });
  }
  $('tqFile').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f || fileTarget == null) return;
    try {
      const d = await shrink(f);
      if (fileTarget === 'cover') S.cover.own = d;
      else { const s = S.slides[fileTarget]; s.own = d; if (!/^img-/.test(layoutOf(s, fileTarget))) s.lay = 'img-r'; }
      save(); render();
    } catch (er) { alert(`Rasmni o'qib bo'lmadi.`); }
  });

  /* ---------- Tanlovlar ---------- */
  function setOn(sel, i) { $$(sel).forEach((b, j) => b.classList.toggle('on', i === j)); }
  $$('#tqLg button').forEach((b, i) => b.addEventListener('click', () => { S.lg = i; setOn('#tqLg button', i); save(); render(); }));
  $$('#tqTheme button').forEach((b, i) => b.addEventListener('click', () => { S.theme = b.dataset.t; setOn('#tqTheme button', i); save(); render(); }));
  Object.values(FORM).forEach(id => $(id).addEventListener('input', () => { readForm(); save(); if (id === 'tqImg') render(); else renderFrame(); }));

  /* ---------- Diplom ishidan ma'lumot olish ---------- */
  $('tqFromDip').addEventListener('click', () => {
    const o = store.get('frm4', null);
    if (!o || !o.mavzu) { alert(`Diplom ishi bo'limida hali mavzu kiritilmagan.`); return; }
    $('tqMavzu').value = o.mavzu;
    ['baj', 'rah', 'uni', 'sh'].forEach(k => { if (o[k]) $(FORM[k]).value = o[k]; });
    $('tqTur').value = 'diplom ishi himoyasi';
    S.lg = o.L || 0; setOn('#tqLg button', S.lg);
    let extra = '';
    if (o.pl && o.pl.b) extra = 'Diplom ishining rejasi: ' + o.pl.b.map((b, i) => `${i + 1}-bob «${b}» (${o.pl.p[i].join('; ')})`).join('. ') + '.';
    if (o.extra) extra += (extra ? '\n' : '') + o.extra;
    $('tqExtra').value = extra;
    // Diplom matni yozilgan bo'lsa, xulosasini AI ga kontekst sifatida beramiz
    S.ctx = '';
    const d = store.get('doc4', null);
    if (d && d.html) {
      const dom = new DOMParser().parseFromString(d.html, 'text/html');
      const x = dom.querySelector('section[data-k="xul"]');
      if (x) S.ctx = x.textContent.replace(/\s+/g, ' ').trim().slice(0, 1800);
    }
    readForm(); save(); renderFrame();
    status(S.ctx ? `✓ Ma'lumotlar olindi. Diplom ishining xulosasi ham hisobga olinadi.` : `✓ Ma'lumotlar olindi.`);
  });

  /* ---------- AI javobini slaydlarga ajratish ---------- */
  function parse(t) {
    const out = []; let cur = null, coverR = '';
    String(t).replace(/\*\*/g, '').split('\n').forEach(raw => {
      const l = raw.trim().replace(/^#+\s*/, ''); if (!l) return;
      let m;
      if ((m = l.match(/^T\s*[|:]\s*(.+)$/i))) { coverR = m[1].trim(); return; }
      if ((m = l.match(/^(?:S|SLAYD|SLIDE|С|СЛАЙД)\s*\d*\s*[|:]\s*(.+)$/i))) { cur = { t: m[1].trim(), b: [], n: '', r: '', k: null, lay: 'auto', seed: seed(), own: '' }; out.push(cur); return; }
      if (!cur) return;
      if ((m = l.match(/^R\s*[|:]\s*(.+)$/i))) { cur.r = m[1].trim(); return; }
      if ((m = l.match(/^K\s*[|:]\s*([^|]+)\|?\s*(.*)$/i))) { cur.k = { v: m[1].trim(), d: m[2].trim() }; return; }
      if ((m = l.match(/^(?:N|IZOH|NOTE|NOTES|И|ИЗОҲ)\s*[|:]\s*(.+)$/i))) { cur.n = m[1].trim(); return; }
      if (/^L\s*[|:]/i.test(l)) return;
      if ((m = l.match(/^(?:[-•*–—]|\d+[.)])\s*(.+)$/))) { cur.b.push(m[1].trim()); return; }
      if (cur.b.length < 6) cur.b.push(l);
    });
    return { slides: out.filter(s => s.t), coverR };
  }

  const FMT = `Format qat'iy (boshqa hech narsa yozma):
S|slayd sarlavhasi
R|shu slayd rasmi uchun 2-4 ta INGLIZCHA kalit so'z (fotosurat qidirish uchun, masalan: supermarket shelves products)
- punkt
- punkt
- punkt
K|asosiy raqam|qisqa izoh   (ixtiyoriy qator: faqat slaydda muhim raqam bo'lsa, masalan K|35%|eksport o'sishi)
N|ma'ruzachi uchun izoh (1-2 gap)`;

  function baseCtx() {
    const f = S.f;
    return `Taqdimot mavzusi: "${f.mavzu}". Maqsad: ${f.tur}.` +
      (S.ctx ? ` Diplom ishining xulosasidan parcha (asos sifatida foydalan): ${S.ctx}` : '');
  }

  /* ---------- Yaratish ---------- */
  function setBusy(on) {
    busy = on;
    ['tqGo', 'tqPptx', 'tqAdd'].forEach(id => $(id).disabled = on);
    $$('#slides .sl-bar button, #slides .sl-bar select').forEach(b => b.disabled = on);
    $('tqBar').hidden = !on;
  }

  async function generate() {
    readForm();
    if (!S.f.mavzu.trim()) { alert('Taqdimot mavzusini kiriting'); return; }
    if (S.slides.length && !confirm(`Mavjud slaydlar o'rniga yangilari yaratiladi. Davom etilsinmi?`)) return;
    const n = +S.f.n;
    setBusy(true); $('tqPb').style.width = '15%';
    status(`AI slaydlarni yozmoqda... Bu 30–90 soniya olishi mumkin.`);
    const tick = setInterval(() => { const w = parseFloat($('tqPb').style.width); if (w < 90) $('tqPb').style.width = (w + 3) + '%'; }, 1500);
    try {
      const t = await AI.ask(`${baseCtx()}\n\nShu mavzuda ${n} ta slayddan iborat taqdimot tuz (titul va «rahmat» slaydlari bundan tashqari, ularni yozma). ` +
        `Birinchi slayd — mavzuning dolzarbligi, keyin maqsad va vazifalar, so'ng asosiy mazmun, tahlil va natijalar, oxirgisi — xulosa va takliflar. ` +
        `Har slaydda 3-5 ta qisqa punkt (har biri 15 so'zdan oshmasin), aniq fakt va raqamlar bilan. 2-3 ta slaydga K| qatori bilan asosiy raqam qo'sh.\n` +
        `Eng birinchi qatorda titul slaydi rasmi uchun yoz: T|2-4 ta inglizcha kalit so'z.\n\n${FMT}\n\nT|...\nS|...`,
        { lang: S.lg, extra: S.f.extra.trim() });
      const r = parse(t);
      if (r.slides.length < 2) throw new Error(`AI javobini tushunib bo'lmadi. Qayta urinib ko'ring.`);
      S.slides = r.slides.slice(0, n);
      S.cover = { r: r.coverR, seed: seed(), own: S.cover.own || '' };
      save(); render();
      status(`✅ ${S.slides.length + 2} ta slayd tayyor.${imgsOn() ? (gemOn() ? ' Rasmlarni Gemini chizmoqda — biroz kuting.' : ' Rasmlar yuklanmoqda.') : ''} Tekshirib, tahrirlang.`);
      $('tqResult').scrollIntoView({ behavior: 'smooth' });
    } catch (e) { status('❌ ' + e.message); }
    clearInterval(tick); $('tqPb').style.width = '100%';
    setBusy(false);
  }
  $('tqGo').addEventListener('click', generate);

  async function regen(i) {
    if (busy) return;
    const s = S.slides[i];
    setBusy(true); $('tqPb').style.width = '40%';
    status(`Slayd qayta yozilmoqda: ${s.t}`);
    try {
      const near = S.slides.map(x => x.t).join('; ');
      const t = await AI.ask(`${baseCtx()}\nTaqdimotdagi slaydlar: ${near}.\n\n«${s.t}» slaydini yangidan, boshqacha va mazmunliroq yoz: 3-5 ta qisqa punkt, aniq fakt va raqamlar bilan. Faqat bitta slayd.\n\n${FMT}`,
        { lang: S.lg, extra: S.f.extra.trim() });
      const r = parse(t).slides[0];
      if (!r || !r.b.length) throw new Error(`AI javobini tushunib bo'lmadi. Qayta urinib ko'ring.`);
      r.lay = s.lay; r.own = s.own;
      S.slides[i] = r; save(); render();
      status(`✅ ${i + 2}-slayd qayta yozildi.`);
    } catch (e) { status('❌ ' + e.message); }
    setBusy(false);
  }

  /* ---------- Tartib (layout) tanlash ---------- */
  function autoLay(s, i) {
    const n = s.b.length;
    if (s.k && s.k.v) return 'stat';
    const pat = imgsOn() ? ['img-r', 'cards', 'img-l', 'steps', 'img-r', 'list', 'img-l', 'cards'] : ['cards', 'list', 'steps', 'cards', 'list'];
    for (let j = 0; j < pat.length; j++) {
      const L = pat[(i + j) % pat.length];
      if (L === 'cards' && !(n >= 2 && n <= 4 && s.b.every(x => x.length <= 130))) continue;
      if (L === 'steps' && !(n >= 3 && n <= 5 && s.b.every(x => x.length <= 90))) continue;
      return L;
    }
    return imgsOn() ? 'img-r' : 'list';
  }
  const layoutOf = (s, i) => (s.lay && s.lay !== 'auto') ? s.lay : autoLay(s, i);

  /* ---------- Chizma: o'lchamlar dyuymda, slayd 13.333 x 7.5 ---------- */
  const W = 13.333, H = 7.5;
  const TH = () => THEMES[S.theme] || THEMES.lojuvard;
  const two = n => String(n).padStart(2, '0');
  const rgba = (h, a = 1) => `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
  const agendaOn = () => S.agenda !== false && S.slides.length >= 3;
  const total = () => S.slides.length + 2 + (agendaOn() ? 1 : 0);
  const firstNum = () => agendaOn() ? 3 : 2;

  /* Matn qutiga sig'adigan eng katta shrift (pt). cw — harfning o'rtacha kengligi (em) */
  function fit(txt, w, h, max, min = 10, cw = .55, lh = 1.2) {
    const paras = String(txt || ' ').split('\n');
    for (let pt = max; pt > min; pt--) {
      const cpl = Math.max(1, Math.floor(w * 72 / (pt * cw)));
      const lines = paras.reduce((a, l) => a + Math.max(1, Math.ceil(l.length / cpl)), 0);
      if (lines * pt * lh <= h * 72) return pt;
    }
    return min;
  }

  /* Fon rasmi: gradient, yumshoq rangli dog'lar, nuqtalar va girih yulduzi (canvas, bir marta chiziladi) */
  const BGC = {};
  function bgImg(v) {
    const id = S.theme + v;
    if (BGC[id]) return BGC[id];
    const T = TH(), w = 1600, h = 900, c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d'), k = T.dark ? 1 : .7;
    const g = x.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, rgba(T.bg)); g.addColorStop(1, rgba(T.bg2));
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    const blob = (cx, cy, r, col, a) => {
      const rg = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      rg.addColorStop(0, rgba(col, a)); rg.addColorStop(1, rgba(col, 0));
      x.fillStyle = rg; x.fillRect(0, 0, w, h);
    };
    const star = (cx, cy, R, col, lw) => {
      x.save(); x.strokeStyle = col; x.lineWidth = lw;
      for (let s = 0; s < 2; s++) {
        x.beginPath();
        for (let i = 0; i <= 4; i++) { const a = s * Math.PI / 4 + i * Math.PI / 2; x[i ? 'lineTo' : 'moveTo'](cx + R * Math.cos(a), cy + R * Math.sin(a)); }
        x.stroke();
      }
      x.beginPath(); x.arc(cx, cy, R * .42, 0, 7); x.stroke();
      x.restore();
    };
    const dots = (ox, oy, nx, ny, col) => {
      x.fillStyle = col;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { x.beginPath(); x.arc(ox + i * 26, oy + j * 26, 3, 0, 7); x.fill(); }
    };
    const ink = T.dark ? 'FFFFFF' : T.tc;
    if (v === 'c') {
      blob(w * .88, h * .08, 760, T.ac, .32 * k);
      blob(w * .02, h * .98, 640, T.ac2, .26 * k);
      star(110, h - 110, 260, rgba(T.ac, T.dark ? .28 : .35), 4);
      star(110, h - 110, 170, rgba(T.ac, T.dark ? .18 : .25), 3);
      dots(70, 70, 7, 4, rgba(ink, .12));
    } else {
      blob(w * 1.02, -40, 640, T.ac, .2 * k);
      blob(-40, h + 40, 520, T.ac2, .14 * k);
      star(w - 70, 70, 170, rgba(T.ac, T.dark ? .22 : .3), 3);
      dots(w - 300, h - 150, 6, 3, rgba(ink, .09));
    }
    return BGC[id] = c.toDataURL('image/jpeg', .9);
  }

  /* Halqa diagramma (statistika slaydi uchun) */
  function pctOf(v) {
    const m = String(v).match(/(\d+(?:[.,]\d+)?)\s*%/);
    const p = m ? parseFloat(m[1].replace(',', '.')) : NaN;
    return p > 0 && p <= 100 ? p / 100 : .75;
  }
  function ringImg(p) {
    const T = TH(), n = 600, c = document.createElement('canvas');
    c.width = c.height = n;
    const x = c.getContext('2d'), r = n / 2 - 40;
    x.lineWidth = 46; x.lineCap = 'round';
    x.strokeStyle = rgba(T.dark ? 'FFFFFF' : T.tc, .12);
    x.beginPath(); x.arc(n / 2, n / 2, r, 0, 7); x.stroke();
    const g = x.createLinearGradient(0, 0, n, n);
    g.addColorStop(0, rgba(T.ac)); g.addColorStop(1, rgba(T.ac2));
    x.strokeStyle = g;
    x.beginPath(); x.arc(n / 2, n / 2, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); x.stroke();
    return c.toDataURL('image/png');
  }

  /* --- Qismlar --- */
  function chrome(T, els, n, x0 = .7) {
    els.push({ k: 'rect', x: x0, y: .45, w: .64, h: .36, fill: T.ac, r: .18 });
    els.push({ k: 'text', x: x0, y: .45, w: .64, h: .36, text: two(n), pt: 11, b: 1, c: T.on, al: 'center', va: 'middle' });
    els.push({ k: 'text', x: x0 + .8, y: .45, w: 7, h: .36, text: (S.f.mavzu || '').slice(0, 80), pt: 10, c: T.fg, a: .7, va: 'middle' });
    els.push({ k: 'rect', x: .7, y: 6.98, w: W - 1.4, h: .015, fill: T.fg, a: .22 });
    els.push({ k: 'text', x: W - 2.7, y: 7.03, w: 2, h: .32, text: `${two(n)} / ${two(total())}`, pt: 9, c: T.fg, a: .7, al: 'right', va: 'middle' });
  }
  function title(T, els, text, x, w, ed = 't') {
    els.push({ k: 'text', x, y: .95, w, h: 1.2, text, pt: fit(text, w, 1.2, 32, 16, .6, 1.12), b: 1, f: 'h', c: T.tc, va: 'bottom', lh: 1.12, ed });
    els.push({ k: 'rect', x, y: 2.3, w: .9, h: .08, fill: T.ac, r: .04 });
  }
  function rows(T, els, items, x, y, w, h) {
    const n = Math.max(1, items.length), rh = h / n;
    const pt = Math.min(...items.map(t => fit(t, w - .95, rh - .14, 18, 9)));
    items.forEach((t, j) => {
      const yy = y + j * rh;
      els.push({ k: 'text', x, y: yy, w: .85, h: rh, text: two(j + 1), pt: Math.min(22, pt + 5), b: 1, f: 'h', c: j % 2 ? T.ac2 : T.ac, va: 'middle' });
      els.push({ k: 'text', x: x + .9, y: yy, w: w - .9, h: rh, text: t, pt, c: T.fg, va: 'middle', ed: 'b', j });
      if (j < n - 1) els.push({ k: 'rect', x: x + .9, y: yy + rh - .008, w: w - .9, h: .015, fill: T.fg, a: .14 });
    });
  }

  /* --- Slaydlar --- */
  function buildCover() {
    const T = TH(), f = S.f, els = [], im = hasCoverImg();
    if (im) {
      els.push({ k: 'rect', x: 7.7, y: 1.05, w: 5.0, h: 5.9, fill: T.ac2, a: 0, line: { c: T.ac2, w: 2.5 }, r: .3 });
      els.push({ k: 'img', key: 'cover', sp: coverImg(), x: 7.4, y: .75, w: 5.0, h: 5.9, r: .3 });
    }
    const tw = im ? 6.2 : W - 1.6;
    const chip = (f.tur || '').toUpperCase();
    if (chip) {
      const cw = Math.min(tw, chip.length * 11 * .66 / 72 + .55);
      els.push({ k: 'rect', x: .8, y: 1.15, w: cw, h: .44, fill: T.ac, r: .22 });
      els.push({ k: 'text', x: .8, y: 1.15, w: cw, h: .44, text: chip, pt: 11, b: 1, c: T.on, al: 'center', va: 'middle' });
    }
    const t = f.mavzu || 'Taqdimot mavzusi';
    els.push({ k: 'text', x: .8, y: 1.85, w: tw, h: 2.9, text: t, pt: fit(t, tw, 2.9, 44, 20, .62, 1.1), b: 1, f: 'h', c: T.tc, va: 'bottom', lh: 1.1 });
    els.push({ k: 'rect', x: .8, y: 5.0, w: 1.2, h: .09, fill: T.ac, r: .045 });
    const who = [];
    if (f.uni) who.push(f.uni);
    if (f.baj) who.push(`${LANG.speaker[S.lg]}: ${f.baj}`);
    if (f.rah) who.push(`${LANG.sup[S.lg]}: ${f.rah}`);
    if (f.sh) who.push(f.sh);
    if (who.length) els.push({ k: 'text', x: .8, y: 5.25, w: tw, h: 1.7, text: who.join('\n'), pt: fit(who.join('\n'), tw, 1.7, 15, 10), c: T.fg, va: 'top', lh: 1.45 });
    return { bg: 'c', els };
  }

  function buildAgenda() {
    const T = TH(), els = [], list = S.slides.map(s => s.t).slice(0, 10);
    chrome(T, els, 2);
    title(T, els, LANG.plan[S.lg], .7, W - 1.4, '');
    const cols = list.length > 5 ? 2 : 1, per = Math.ceil(list.length / cols), gap = .5;
    const cw = (W - 1.4 - gap * (cols - 1)) / cols, rh = Math.min(.9, 4.3 / per);
    const pt = Math.min(...list.map(t => fit(t, cw - 1.0, rh - .12, 17, 10)));
    list.forEach((t, j) => {
      const x = .7 + Math.floor(j / per) * (cw + gap), y = 2.6 + (j % per) * rh;
      els.push({ k: 'rect', x, y: y + (rh - .5) / 2, w: .7, h: .5, fill: T.ac, a: .16, r: .12 });
      els.push({ k: 'text', x, y: y + (rh - .5) / 2, w: .7, h: .5, text: two(j + firstNum()), pt: 13, b: 1, c: T.dark ? T.ac : T.ac, al: 'center', va: 'middle' });
      els.push({ k: 'text', x: x + .9, y, w: cw - .9, h: rh, text: t, pt, c: T.fg, va: 'middle' });
    });
    return { bg: 'p', els };
  }

  function buildSlide(s, i) {
    const T = TH(), L = layoutOf(s, i), els = [], n = i + firstNum();
    const items = s.b.length ? s.b : [''];
    if (L === 'img-r' || L === 'img-l') {
      const R = L === 'img-r', px = R ? W - 5.6 : .7, tx = R ? .7 : 6.15, tw = W - 6.85;
      els.push({ k: 'rect', x: px + (R ? .28 : -.28), y: .88, w: 4.9, h: 5.85, fill: T.ac, a: 0, line: { c: T.ac, w: 2.5 }, r: .28 });
      els.push({ k: 'img', key: i, sp: slideImg(s), x: px, y: .6, w: 4.9, h: 5.85, r: .28 });
      chrome(T, els, n, tx);
      title(T, els, s.t, tx, tw);
      rows(T, els, items, tx, 2.6, tw, 4.15);
    } else if (L === 'cards') {
      chrome(T, els, n);
      title(T, els, s.t, .7, W - 1.4);
      const k = items.length, cols = k <= 4 ? k : Math.ceil(k / 2), rws = Math.ceil(k / cols), gap = .3;
      const cw = (W - 1.4 - gap * (cols - 1)) / cols, ch = (4.15 - gap * (rws - 1)) / rws;
      const pt = Math.min(...items.map(t => fit(t, cw - .5, ch - 1.45, 21, 9)));
      items.forEach((t, j) => {
        const x = .7 + (j % cols) * (cw + gap), y = 2.65 + Math.floor(j / cols) * (ch + gap), col = j % 2 ? T.ac2 : T.ac;
        els.push({ k: 'rect', x, y, w: cw, h: ch, fill: T.card, a: T.dark ? .85 : 1, r: .2, line: T.dark ? null : { c: T.ac, w: .75, a: .25 } });
        els.push({ k: 'rect', x: x + .28, y: y + .3, w: .7, h: .08, fill: col, r: .04 });
        els.push({ k: 'text', x: x + .28, y: y + .45, w: cw - .5, h: .7, text: two(j + 1), pt: 28, b: 1, f: 'h', c: col, va: 'top' });
        els.push({ k: 'text', x: x + .28, y: y + 1.15, w: cw - .5, h: ch - 1.45, text: t, pt, c: T.fg, va: 'middle', ed: 'b', j });
      });
    } else if (L === 'steps') {
      chrome(T, els, n);
      title(T, els, s.t, .7, W - 1.4);
      const k = items.length, cw = (W - 1.4) / k, cy = 3.55;
      const pt = Math.min(...items.map(t => fit(t, cw - .35, 2.4, 19, 9)));
      els.push({ k: 'rect', x: .7 + cw / 2, y: cy - .03, w: cw * (k - 1), h: .06, fill: T.ac, a: .55 });
      items.forEach((t, j) => {
        const cx = .7 + j * cw + cw / 2, col = j % 2 ? T.ac2 : T.ac;
        els.push({ k: 'ellipse', x: cx - .62, y: cy - .62, w: 1.24, h: 1.24, fill: col, a: .2 });
        els.push({ k: 'ellipse', x: cx - .45, y: cy - .45, w: .9, h: .9, fill: col });
        els.push({ k: 'text', x: cx - .45, y: cy - .45, w: .9, h: .9, text: two(j + 1), pt: 16, b: 1, c: T.on, al: 'center', va: 'middle' });
        els.push({ k: 'text', x: cx - cw / 2 + .17, y: 4.4, w: cw - .34, h: 2.4, text: t, pt, c: T.fg, al: 'center', va: 'top', ed: 'b', j });
      });
    } else if (L === 'stat') {
      chrome(T, els, n);
      title(T, els, s.t, .7, W - 1.4);
      const k = s.k || { v: '', d: '' };
      els.push({ k: 'raw', data: ringImg(pctOf(k.v)), x: .95, y: 2.6, w: 3.4, h: 3.4 });
      els.push({ k: 'text', x: 1.2, y: 3.75, w: 2.9, h: 1.1, text: k.v, pt: fit(k.v, 2.6, 1.0, 44, 16, .62), b: 1, f: 'h', c: T.tc, al: 'center', va: 'middle', ed: 'kv' });
      els.push({ k: 'text', x: .7, y: 6.1, w: 3.9, h: .8, text: k.d, pt: fit(k.d, 3.9, .8, 14, 9), c: T.fg, al: 'center', va: 'top', ed: 'kd' });
      rows(T, els, items, 5.3, 2.6, W - 6.0, 4.15);
    } else {
      chrome(T, els, n);
      title(T, els, s.t, .7, W - 1.4);
      rows(T, els, items, .7, 2.6, W - 1.4, 4.15);
    }
    return { bg: 'p', els };
  }

  function buildEnd() {
    const T = TH(), els = [], f = S.f, t = LANG.thanks[S.lg];
    els.push({ k: 'text', x: 1, y: 2.1, w: W - 2, h: 1.7, text: t, pt: fit(t, W - 2, 1.7, 54, 24, .62, 1.1), b: 1, f: 'h', c: T.tc, al: 'center', va: 'bottom', lh: 1.1 });
    els.push({ k: 'rect', x: W / 2 - .6, y: 4.0, w: 1.2, h: .09, fill: T.ac, r: .045 });
    els.push({ k: 'text', x: 1, y: 4.25, w: W - 2, h: .6, text: LANG.questions[S.lg], pt: 20, c: T.fg, al: 'center', va: 'middle' });
    if (f.baj) els.push({ k: 'text', x: 1, y: 4.9, w: W - 2, h: .5, text: f.baj, pt: 14, b: 1, c: T.fg, a: .8, al: 'center', va: 'middle' });
    return { bg: 'c', els };
  }

  /* ---------- Ko'rinish (HTML) ---------- */
  const IN = 100 / W; // 1 dyuym = shuncha cqw
  const PT = IN / 72;
  const box = e => `left:${(e.x * IN).toFixed(3)}cqw;top:${(e.y * IN).toFixed(3)}cqw;width:${(e.w * IN).toFixed(3)}cqw;height:${(e.h * IN).toFixed(3)}cqw;`;
  const VA = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };
  function elHtml(e) {
    if (e.k === 'rect' || e.k === 'ellipse') {
      const rad = e.k === 'ellipse' ? '50%' : `${((e.r || 0) * IN).toFixed(3)}cqw`;
      const bd = e.line ? `border:${(e.line.w * PT).toFixed(3)}cqw solid ${rgba(e.line.c, e.line.a == null ? 1 : e.line.a)};` : '';
      return `<div class="el" style="${box(e)}background:${rgba(e.fill, e.a == null ? 1 : e.a)};border-radius:${rad};${bd}"></div>`;
    }
    if (e.k === 'text') {
      const ed = e.ed ? ` contenteditable="true" data-ed="${e.ed}"${e.j != null ? ` data-j="${e.j}"` : ''}` : '';
      return `<div class="el tx${e.f === 'h' ? ' hf' : ''}" style="${box(e)}font-size:${(e.pt * PT).toFixed(3)}cqw;line-height:${e.lh || 1.2};` +
        `color:${rgba(e.c, e.a == null ? 1 : e.a)};font-weight:${e.b ? 800 : 400};text-align:${e.al || 'left'};justify-content:${VA[e.va || 'top']}"><div${ed}>${esc(e.text)}</div></div>`;
    }
    if (e.k === 'raw') return `<img class="el" style="${box(e)}" src="${e.data}" alt="">`;
    if (e.k === 'img') {
      const r = `border-radius:${((e.r || 0) * IN).toFixed(3)}cqw;`;
      return e.sp.url
        ? `<div class="el pic" style="${box(e)}${r}"><img src="${esc(e.sp.url)}" alt="" loading="lazy" onerror="this.parentNode.classList.add('noimg')"></div>`
        : `<div class="el pic wait" style="${box(e)}${r}"><img alt="" data-sp="${esc(JSON.stringify(e.sp))}"></div>`;
    }
    return '';
  }
  const slideBox = (m, extra = '') => `<div class="slide${m.bg === 'c' ? ' sc' : ''}${extra}">${m.els.map(elHtml).join('')}</div>`;

  function coverHtml() {
    const im = hasCoverImg();
    return `<div class="sl-bar"><span>1 · Titul</span>` +
      (im ? `<button type="button" data-a="img" data-i="cover" title="Boshqa rasm">🖼</button>` : '') +
      `<button type="button" data-a="file" data-i="cover" title="O'z rasmingizni qo'yish">📁</button>` +
      (S.cover.own ? `<button type="button" data-a="unown" data-i="cover" title="Yuklangan rasmni olib tashlash">⨯🖼</button>` : '') + `</div>` +
      slideBox(buildCover());
  }
  function agendaHtml() {
    if (S.slides.length < 3) return '';
    if (S.agenda === false) return `<div class="sl-bar"><span>Reja slaydi yashirilgan</span><button type="button" data-a="agenda" data-i="agenda">+ Reja slaydini qo'shish</button></div>`;
    return `<div class="sl-bar"><span>2 · ${LANG.plan[S.lg]}</span><button type="button" data-a="agenda" data-i="agenda" title="Reja slaydini olib tashlash">✕</button></div>` + slideBox(buildAgenda());
  }
  function endHtml() { return `<div class="sl-bar"><span>${total()} · Yakuniy slayd</span></div>` + slideBox(buildEnd()); }

  function slideHtml(s, i) {
    const L = layoutOf(s, i), isImg = /^img-/.test(L);
    const opts = Object.entries(LAYOUTS).map(([v, t]) => `<option value="${v}"${(s.lay || 'auto') === v ? ' selected' : ''}>${t}</option>`).join('');
    return `<div class="sl-wrap" data-i="${i}"><div class="sl-bar"><span>${i + firstNum()}-slayd</span>` +
      `<select data-a="lay" title="Slayd tartibi">${opts}</select>` +
      (isImg ? `<button type="button" data-a="img" title="Boshqa rasm">🖼</button>` : '') +
      `<button type="button" data-a="file" title="O'z rasmingizni qo'yish">📁</button>` +
      `<button type="button" data-a="up" title="Yuqoriga" ${i ? '' : 'disabled'}>↑</button>` +
      `<button type="button" data-a="re" title="Matnni qayta yozish">↻</button>` +
      `<button type="button" data-a="del" title="O'chirish">✕</button></div>` +
      slideBox(buildSlide(s, i)) +
      `<textarea class="sl-notes" rows="2" placeholder="Ma'ruzachi izohi (slaydda ko'rinmaydi)">${esc(s.n || '')}</textarea></div>`;
  }

  function setVars() {
    const el = $('slides');
    el.style.setProperty('--bgc', `url(${bgImg('c')})`);
    el.style.setProperty('--bgp', `url(${bgImg('p')})`);
    el.style.setProperty('--sl-ac', rgba(TH().ac));
  }
  function render() {
    $('tqResult').hidden = !S.slides.length;
    if (!S.slides.length) { $('slides').innerHTML = ''; return; }
    setVars();
    const warn = gemOff && imgsOn() ? `<p class="note warn top">⚠ Gemini rasm chiza olmadi: ${esc(gemOff)}. Shuning uchun Wikimedia Commons'dagi erkin fotosuratlar qo'yildi.</p>` : '';
    $('slides').innerHTML = warn + `<div class="sl-wrap" id="slCover">${coverHtml()}</div>` +
      `<div class="sl-wrap" id="slAgenda">${agendaHtml()}</div>` +
      S.slides.map(slideHtml).join('') + `<div class="sl-wrap" id="slEnd">${endHtml()}</div>`;
    hydrate();
  }
  /* Forma o'zgarganda faqat titul, reja va yakuniy slaydni yangilash (tahrir fokusini buzmaslik uchun) */
  function renderFrame() {
    if (!S.slides.length) return;
    $('slCover').innerHTML = coverHtml();
    $('slAgenda').innerHTML = agendaHtml();
    $('slEnd').innerHTML = endHtml();
    hydrate();
  }

  /* Slayddagi tahrirlarni saqlash */
  let dirty = false;
  $('slides').addEventListener('input', e => {
    const w = e.target.closest('.sl-wrap[data-i]'); if (!w) return;
    const i = +w.dataset.i, s = S.slides[i];
    const t = w.querySelector('[data-ed="t"]'); if (t) s.t = t.innerText.trim();
    const bs = [...w.querySelectorAll('[data-ed="b"]')].sort((a, b) => a.dataset.j - b.dataset.j);
    if (bs.length) s.b = bs.flatMap(x => x.innerText.split('\n')).map(x => x.trim()).filter(Boolean);
    const kv = w.querySelector('[data-ed="kv"]');
    if (kv) s.k = { v: kv.innerText.trim(), d: (w.querySelector('[data-ed="kd"]') || {}).innerText.trim() };
    s.n = w.querySelector('.sl-notes').value;
    if (e.target.isContentEditable) dirty = true;
    save();
  });
  /* Tahrir tugagach (boshqa joy bosilganda) shrift o'lchamlari va reja slaydi yangilanadi */
  $('slides').addEventListener('focusout', e => {
    if (!dirty || !e.target.isContentEditable) return;
    dirty = false;
    setTimeout(() => { if (!document.activeElement || !document.activeElement.isContentEditable) render(); }, 0);
  });
  $('slides').addEventListener('change', e => {
    const sel = e.target.closest('select[data-a="lay"]'); if (!sel) return;
    const s = S.slides[+sel.closest('.sl-wrap').dataset.i];
    s.lay = sel.value;
    if (s.lay === 'stat' && !s.k) s.k = { v: '75%', d: 'izoh' };
    save(); render();
  });
  $('slides').addEventListener('click', e => {
    const b = e.target.closest('.sl-bar button'); if (!b || busy) return;
    const a = b.dataset.a;
    if (b.dataset.i === 'agenda') { S.agenda = S.agenda === false; save(); render(); return; }
    if (b.dataset.i === 'cover') {
      if (a === 'img') { S.cover.seed = seed(); S.cover.own = ''; }
      if (a === 'unown') S.cover.own = '';
      if (a === 'file') { fileTarget = 'cover'; $('tqFile').click(); return; }
      save(); renderFrame(); return;
    }
    const i = +b.closest('.sl-wrap').dataset.i, s = S.slides[i];
    if (a === 're') regen(i);
    if (a === 'img') { s.seed = seed(); s.own = ''; save(); render(); }
    if (a === 'file') { fileTarget = i; $('tqFile').click(); }
    if (a === 'del' && confirm(`${i + firstNum()}-slayd o'chirilsinmi?`)) { S.slides.splice(i, 1); save(); render(); }
    if (a === 'up' && i > 0) { [S.slides[i - 1], S.slides[i]] = [S.slides[i], S.slides[i - 1]]; save(); render(); }
  });
  $('tqAdd').addEventListener('click', () => {
    S.slides.push({ t: 'Yangi slayd', b: ['Birinchi punkt', 'Ikkinchi punkt', 'Uchinchi punkt'], n: '', r: '', k: null, lay: 'auto', seed: seed(), own: '' });
    save(); render();
  });

  /* ---------- PowerPoint ---------- */
  function loadPptx() {
    if (window.PptxGenJS) return Promise.resolve(window.PptxGenJS);
    return PPTX_CDN.reduce((p, src) => p.catch(() => new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => window.PptxGenJS ? ok(window.PptxGenJS) : no(new Error('pptx'));
      s.onerror = () => { s.remove(); no(new Error('pptx')); };
      document.head.appendChild(s);
    })), Promise.reject(new Error('start')));
  }

  /* Rasmni quti o'lchamiga qirqish (cover); r bo'lsa burchaklari yumaloq PNG */
  function cropTo(src, bw, bh, r = 0) {
    return new Promise((ok, no) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      const to = setTimeout(() => no(new Error('timeout')), 60000);
      im.onload = () => {
        clearTimeout(to);
        try {
          const ar = bw / bh; let sw = im.naturalWidth, sh = sw / ar;
          if (sh > im.naturalHeight) { sh = im.naturalHeight; sw = sh * ar; }
          const c = document.createElement('canvas');
          c.width = Math.min(r ? 1000 : 1400, Math.round(sw)); c.height = Math.round(c.width / ar);
          const x = c.getContext('2d');
          if (r) {
            const rr = r / bw * c.width;
            x.beginPath(); x.roundRect(0, 0, c.width, c.height, rr); x.clip();
          }
          x.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, 0, 0, c.width, c.height);
          ok(r ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', .85));
        } catch (e) { no(e); }
      };
      im.onerror = () => { clearTimeout(to); no(new Error('img')); };
      im.src = src;
    });
  }

  async function toPptx(progress) {
    const P = await loadPptx();
    const T = TH(), f = S.f;
    const models = [{ m: buildCover() }];
    if (agendaOn()) models.push({ m: buildAgenda() });
    S.slides.forEach((s, i) => models.push({ m: buildSlide(s, i), n: s.n }));
    models.push({ m: buildEnd() });

    /* Rasmlarni oldindan tayyorlash (4 tadan parallel) */
    const jobs = [];
    models.forEach(({ m }) => m.els.forEach(e => { if (e.k === 'img') jobs.push(e); }));
    const IM = {}; let done = 0, failed = 0;
    const totalJobs = jobs.length;
    const worker = async () => {
      while (jobs.length) {
        const e = jobs.shift(), src = e.sp;
        try { IM[e.key] = await cropTo(await srcOf(src), e.w, e.h, e.r); }
        catch (er) {
          // Gemini chiza olmasa, shu rasm uchun Wikimedia fotosuratini sinaymiz
          if (src.g) { try { IM[e.key] = await cropTo(await wikiSrc(src.g[0], src.g[1]), e.w, e.h, e.r); } catch (e2) { failed++; } }
          else failed++;
        }
        progress(`Rasmlar tayyorlanmoqda: ${++done}/${totalJobs}`);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    progress('Fayl yig\'ilmoqda...');

    const p = new P();
    p.layout = 'LAYOUT_WIDE';
    p.title = f.mavzu || 'Taqdimot';
    if (f.baj) p.author = f.baj;
    const R = p.ShapeType;
    const tr = a => Math.round((1 - (a == null ? 1 : a)) * 100);
    const BG = { c: bgImg('c'), p: bgImg('p') };

    const draw = (sl, e) => {
      if (e.k === 'rect' || e.k === 'ellipse') {
        const o = {
          x: e.x, y: e.y, w: e.w, h: e.h,
          fill: { color: e.fill, transparency: tr(e.a) },
          line: e.line ? { color: e.line.c, width: e.line.w, transparency: tr(e.line.a) } : { type: 'none' }
        };
        if (e.k === 'rect' && e.r) o.rectRadius = e.r;
        sl.addShape(e.k === 'ellipse' ? R.ellipse : e.r ? R.roundRect : R.rect, o);
      } else if (e.k === 'text') {
        sl.addText(e.text || '', {
          x: e.x, y: e.y, w: e.w, h: e.h, margin: 0, fontFace: 'Arial', fontSize: e.pt, bold: !!e.b,
          color: e.c, transparency: tr(e.a), align: e.al || 'left', valign: e.va || 'top', lineSpacingMultiple: e.lh || 1.2
        });
      } else if (e.k === 'raw') {
        sl.addImage({ data: e.data, x: e.x, y: e.y, w: e.w, h: e.h });
      } else if (e.k === 'img') {
        if (IM[e.key]) sl.addImage({ data: IM[e.key], x: e.x, y: e.y, w: e.w, h: e.h });
        else sl.addShape(R.roundRect, { x: e.x, y: e.y, w: e.w, h: e.h, rectRadius: e.r || 0, fill: { color: T.card }, line: { type: 'none' } });
      }
    };
    models.forEach(({ m, n }) => {
      const sl = p.addSlide();
      sl.background = { color: T.bg };
      sl.addImage({ data: BG[m.bg], x: 0, y: 0, w: W, h: H });
      m.els.forEach(e => draw(sl, e));
      if (n) sl.addNotes(n);
    });

    await p.writeFile({ fileName: 'taqdimot.pptx' });
    return failed;
  }

  $('tqPptx').addEventListener('click', async () => {
    const b = $('tqPptx'), t = b.textContent;
    b.disabled = true; b.textContent = '⏳ Tayyorlanmoqda...';
    try {
      const failed = await toPptx(m => { b.textContent = '⏳ ' + m; });
      status(failed ? `✅ PowerPoint saqlandi. ${failed} ta rasm yuklanmadi — ularning o'rnida rangli fon turibdi (🖼 bilan almashtirib, qayta yuklab oling).` : '✅ PowerPoint fayli saqlandi.');
    } catch (e) { console.error(e); alert(`PowerPoint faylini tayyorlab bo'lmadi (internet kerak). PDF orqali saqlashingiz mumkin.`); }
    b.disabled = false; b.textContent = t;
  });

  /* ---------- PDF: har bir slayd alohida albom sahifada ---------- */
  $('tqPdf').addEventListener('click', () => {
    $$('#slides img[loading]').forEach(im => im.loading = 'eager');
    const st = document.createElement('style');
    st.textContent = '@page{size:A4 landscape;margin:0}';
    document.head.appendChild(st);
    document.body.classList.add('print-slides');
    const done = () => { document.body.classList.remove('print-slides'); st.remove(); removeEventListener('afterprint', done); };
    addEventListener('afterprint', done);
    print();
  });

  /* ---------- Boshlang'ich holat ---------- */
  S.slides.forEach(s => { if (s.seed == null) s.seed = seed(); if (!s.lay) s.lay = 'auto'; });
  fillForm();
  setOn('#tqLg button', S.lg);
  setOn('#tqTheme button', $$('#tqTheme button').findIndex(b => b.dataset.t === S.theme));
  readForm();
  render();
})();
