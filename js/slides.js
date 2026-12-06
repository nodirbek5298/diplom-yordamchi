/* Taqdimot: AI bilan dizaynli slaydlar, rasmlar, tahrirlash va PowerPoint / PDF ga saqlash */
'use strict';

(() => {
  const K = 'tq1';
  const PPTX_CDN = [
    'https://cdn.jsdelivr.net/npm/pptxgenjs@4.0.1/dist/pptxgen.bundle.js',
    'https://unpkg.com/pptxgenjs@4.0.1/dist/pptxgen.bundle.js'
  ];
  /* Ranglar: fon, sarlavha, matn, urg'u, kartochka foni */
  const THEMES = {
    naqsh:    { bg: '0B2A4A', tc: 'D4A72C', fg: 'FFFFFF', ac: '0E8A94', card: '12385F' },
    oq:       { bg: 'FFFFFF', tc: '0B2A4A', fg: '1D2B3A', ac: '0E8A94', card: 'EAF5F6' },
    qogoz:    { bg: 'F8F3E6', tc: '0B2A4A', fg: '1D2B3A', ac: 'B3352B', card: 'FFFDF8' },
    yashil:   { bg: '0F3D2E', tc: 'F5D76E', fg: 'FFFFFF', ac: '3FB68B', card: '15523E' },
    binafsha: { bg: '2A1B4A', tc: 'FFB86B', fg: 'FFFFFF', ac: '9B6BFF', card: '3A2766' }
  };
  const LAYOUTS = { auto: 'Avto tartib', 'img-r': "Rasm o'ngda", 'img-l': 'Rasm chapda', cards: 'Kartochkalar', steps: 'Bosqichlar', stat: 'Katta raqam', list: "Ro'yxat" };
  const FORM = { mavzu: 'tqMavzu', n: 'tqN', tur: 'tqTur', baj: 'tqBaj', rah: 'tqRah', uni: 'tqUni', sh: 'tqSh', extra: 'tqExtra', img: 'tqImg' };

  let S = store.get(K, null) || {};
  S = Object.assign({ f: {}, lg: 0, theme: 'naqsh', slides: [], ctx: '', cover: { r: '', seed: 1, own: '' } }, S);
  if (!THEMES[S.theme]) S.theme = 'naqsh';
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
      if (L === 'cards' && !(n >= 2 && n <= 4 && s.b.every(x => x.length <= 110))) continue;
      if (L === 'steps' && !(n >= 3 && n <= 5 && s.b.every(x => x.length <= 75))) continue;
      return L;
    }
    return imgsOn() ? 'img-r' : 'list';
  }
  const layoutOf = (s, i) => (s.lay && s.lay !== 'auto') ? s.lay : autoLay(s, i);

  /* Matn hajmiga qarab shrift o'lchami (cqw — slayd kengligining foizi) */
  function fsize(b, L) {
    const n = b.join(' ').length;
    const base = { list: 2.3, 'img-r': 2.05, 'img-l': 2.05, cards: 1.75, steps: 1.6, stat: 1.95 }[L] || 2.2;
    return +(n > 520 ? base * .78 : n > 380 ? base * .88 : base).toFixed(2);
  }

  /* ---------- Ko'rinish ---------- */
  const pic = sp => sp.url
    ? `<div class="pic"><img src="${esc(sp.url)}" alt="" loading="lazy" onerror="this.parentNode.classList.add('noimg')"></div>`
    : `<div class="pic wait"><img alt="" data-sp="${esc(JSON.stringify(sp))}"></div>`;

  function coverHtml() {
    const f = S.f, who = [];
    if (f.uni) who.push(`<p>${esc(f.uni)}</p>`);
    if (f.baj) who.push(`<p>${LANG.speaker[S.lg]}: <b>${esc(f.baj)}</b></p>`);
    if (f.rah) who.push(`<p>${LANG.sup[S.lg]}: <b>${esc(f.rah)}</b></p>`);
    if (f.sh) who.push(`<p>${esc(f.sh)}</p>`);
    const im = hasCoverImg();
    return `<div class="sl-bar"><span>1 · Titul</span>` +
      (im ? `<button type="button" data-a="img" data-i="cover" title="Boshqa rasm">🖼</button>` : '') +
      `<button type="button" data-a="file" data-i="cover" title="O'z rasmingizni qo'yish">📁</button>` +
      (S.cover.own ? `<button type="button" data-a="unown" data-i="cover" title="Yuklangan rasmni olib tashlash">⨯🖼</button>` : '') + `</div>` +
      `<div class="slide cover th-${S.theme}">${im ? pic(coverImg()) + '<div class="ov"></div>' : ''}` +
      `<div class="txt"><h3>${esc(f.mavzu || 'Taqdimot mavzusi')}</h3><i class="bar"></i><div class="who">${who.join('')}</div></div></div>`;
  }
  function endHtml() {
    const im = hasCoverImg();
    return `<div class="sl-bar"><span>${S.slides.length + 2} · Yakuniy slayd</span></div>` +
      `<div class="slide end th-${S.theme}">${im ? pic(coverImg()) + '<div class="ov"></div>' : ''}<div class="txt"><h3>${LANG.thanks[S.lg]}</h3><i class="bar"></i></div></div>`;
  }

  function slideHtml(s, i) {
    const L = layoutOf(s, i);
    const lis = (s.b.length ? s.b : ['']).map(x => `<li>${esc(x)}</li>`).join('');
    const ul = `<ul contenteditable="true" class="${L === 'cards' && s.b.length === 3 ? 'c3' : ''}" style="font-size:${fsize(s.b, L)}cqw">${lis}</ul>`;
    const head = `<h3 contenteditable="true">${esc(s.t)}</h3><i class="bar"></i>`;
    let inner;
    if (L === 'img-r' || L === 'img-l') inner = pic(slideImg(s)) + `<div class="txt">${head}${ul}</div>`;
    else if (L === 'stat') {
      const k = s.k || { v: '100%', d: 'izoh' };
      inner = `<div class="txt">${head}<div class="row"><div class="kbox"><div class="kv" contenteditable="true">${esc(k.v)}</div><div class="kd" contenteditable="true">${esc(k.d)}</div></div>${ul}</div></div>`;
    } else inner = `<div class="txt">${head}${ul}</div>`;
    const opts = Object.entries(LAYOUTS).map(([v, t]) => `<option value="${v}"${(s.lay || 'auto') === v ? ' selected' : ''}>${t}</option>`).join('');
    const isImg = /^img-/.test(L);
    return `<div class="sl-wrap" data-i="${i}"><div class="sl-bar"><span>${i + 2}-slayd</span>` +
      `<select data-a="lay" title="Slayd tartibi">${opts}</select>` +
      (isImg ? `<button type="button" data-a="img" title="Boshqa rasm">🖼</button>` : '') +
      `<button type="button" data-a="file" title="O'z rasmingizni qo'yish">📁</button>` +
      `<button type="button" data-a="up" title="Yuqoriga" ${i ? '' : 'disabled'}>↑</button>` +
      `<button type="button" data-a="re" title="Matnni qayta yozish">↻</button>` +
      `<button type="button" data-a="del" title="O'chirish">✕</button></div>` +
      `<div class="slide th-${S.theme} l-${L}">${inner}<span class="num">${i + 2}</span></div>` +
      `<textarea class="sl-notes" rows="2" placeholder="Ma'ruzachi izohi (slaydda ko'rinmaydi)">${esc(s.n || '')}</textarea></div>`;
  }

  function render() {
    $('tqResult').hidden = !S.slides.length;
    if (!S.slides.length) { $('slides').innerHTML = ''; return; }
    const warn = gemOff && imgsOn() ? `<p class="note warn top">⚠ Gemini rasm chiza olmadi: ${esc(gemOff)}. Shuning uchun Wikimedia Commons'dagi erkin fotosuratlar qo'yildi.</p>` : '';
    $('slides').innerHTML = warn + `<div class="sl-wrap" id="slCover">${coverHtml()}</div>` +
      S.slides.map(slideHtml).join('') + `<div class="sl-wrap" id="slEnd">${endHtml()}</div>`;
    hydrate();
  }
  /* Forma o'zgarganda faqat titul va yakuniy slaydni yangilash (tahrir fokusini buzmaslik uchun) */
  function renderFrame() {
    if (!S.slides.length) return;
    $('slCover').innerHTML = coverHtml();
    $('slEnd').innerHTML = endHtml();
    hydrate();
  }

  /* Slayddagi tahrirlarni saqlash */
  $('slides').addEventListener('input', e => {
    const w = e.target.closest('.sl-wrap[data-i]'); if (!w) return;
    const i = +w.dataset.i, s = S.slides[i];
    s.t = w.querySelector('h3').innerText.trim();
    const ul = w.querySelector('ul');
    s.b = ul.innerText.split('\n').map(x => x.trim()).filter(Boolean);
    ul.style.fontSize = fsize(s.b, layoutOf(s, i)) + 'cqw';
    const kv = w.querySelector('.kv');
    if (kv) s.k = { v: kv.innerText.trim(), d: w.querySelector('.kd').innerText.trim() };
    s.n = w.querySelector('.sl-notes').value;
    save();
  });
  $('slides').addEventListener('change', e => {
    const sel = e.target.closest('select[data-a="lay"]'); if (!sel) return;
    const s = S.slides[+sel.closest('.sl-wrap').dataset.i];
    s.lay = sel.value;
    if (s.lay === 'stat' && !s.k) s.k = { v: '100%', d: 'izoh' };
    save(); render();
  });
  $('slides').addEventListener('click', e => {
    const b = e.target.closest('.sl-bar button'); if (!b || busy) return;
    const a = b.dataset.a;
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
    if (a === 'del' && confirm(`${i + 2}-slayd o'chirilsinmi?`)) { S.slides.splice(i, 1); save(); render(); }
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

  /* Rasmni kerakli o'lchamga qirqib (cover), JPEG data-URL qilish */
  function cropTo(src, bw, bh) {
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
          c.width = Math.min(1400, Math.round(sw)); c.height = Math.round(c.width / ar);
          c.getContext('2d').drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, 0, 0, c.width, c.height);
          ok(c.toDataURL('image/jpeg', .85));
        } catch (e) { no(e); }
      };
      im.onerror = () => { clearTimeout(to); no(new Error('img')); };
      im.src = src;
    });
  }

  async function toPptx(progress) {
    const P = await loadPptx();
    const T = THEMES[S.theme] || THEMES.naqsh, f = S.f;
    const W = 13.333, H = 7.5, font = 'Arial', PW = 5.87; // rasm ustuni kengligi
    const lays = S.slides.map((s, i) => layoutOf(s, i));

    /* Rasmlarni oldindan yuklash (4 tadan parallel) */
    const jobs = [];
    if (hasCoverImg()) jobs.push(['cover', coverImg(), W, H]);
    S.slides.forEach((s, i) => { if (/^img-/.test(lays[i])) jobs.push([i, slideImg(s), PW, H]); });
    const IM = {}; let done = 0, failed = 0;
    const worker = async () => {
      while (jobs.length) {
        const [k, src, bw, bh] = jobs.shift();
        try { IM[k] = await cropTo(await srcOf(src), bw, bh); }
        catch (e) {
          // Gemini chiza olmasa, shu rasm uchun Wikimedia fotosuratini sinaymiz
          if (src.g) { try { IM[k] = await cropTo(await wikiSrc(src.g[0], src.g[1]), bw, bh); } catch (e2) { failed++; } }
          else failed++;
        }
        progress(`Rasmlar tayyorlanmoqda: ${++done}/${done + jobs.length}`);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    progress('Fayl yig\'ilmoqda...');

    const p = new P();
    p.layout = 'LAYOUT_WIDE';
    p.title = f.mavzu || 'Taqdimot';
    if (f.baj) p.author = f.baj;
    const R = p.ShapeType;
    const tr = n => ({ transparency: n });

    const deco = (s, opt = {}) => {
      s.background = { color: T.bg };
      if (!opt.noCircles) {
        s.addShape(R.ellipse, { x: W - 2.9, y: -2.9, w: 5.8, h: 5.8, fill: { color: T.ac, ...tr(68) }, line: { type: 'none' } });
        s.addShape(R.ellipse, { x: -1.6, y: H - 1.6, w: 3.2, h: 3.2, fill: { color: T.tc, ...tr(80) }, line: { type: 'none' } });
      }
    };
    const footer = (s, n, x = 0.8) => {
      s.addShape(R.roundRect, { x, y: H - 0.42, w: 1.2, h: 0.06, fill: { color: T.tc }, line: { type: 'none' }, rectRadius: 0.03 });
      s.addText(String(n), { x: W - 1.1, y: H - 0.5, w: 0.8, h: 0.35, fontFace: font, fontSize: 11, color: T.fg, align: 'right', ...tr(25) });
    };
    const title = (s, text, x, w) => {
      s.addText(text, { x, y: 0.35, w, h: 1.2, fontFace: font, fontSize: 30, bold: true, color: T.tc, valign: 'bottom', fit: 'shrink', margin: 0 });
      s.addShape(R.roundRect, { x, y: 1.68, w: 0.95, h: 0.08, fill: { color: T.ac }, line: { type: 'none' }, rectRadius: 0.04 });
    };
    const pt = (b, L) => Math.round(fsize(b, L) * 13.333 * 72 / 100 * 0.98); // cqw -> pt
    const bullets = (s, b, L, box) => {
      if (!b.length) return;
      s.addText(b.map(x => ({ text: x, options: { bullet: { indent: 18 }, breakLine: true } })),
        { ...box, fontFace: font, fontSize: pt(b, L), color: T.fg, valign: 'top', paraSpaceAfter: 8, margin: 0 });
    };
    const photo = (s, key, x, y, w, h) => {
      if (IM[key]) s.addImage({ data: IM[key], x, y, w, h });
      else s.addShape(R.rect, { x, y, w, h, fill: { color: T.card }, line: { type: 'none' } });
    };

    /* Titul */
    const c = p.addSlide();
    deco(c, { noCircles: hasCoverImg() });
    if (hasCoverImg()) {
      photo(c, 'cover', 0, 0, W, H);
      c.addShape(R.rect, { x: 0, y: 0, w: W, h: H, fill: { color: T.bg, ...tr(70) }, line: { type: 'none' } });
      c.addShape(R.rect, { x: 0, y: 0, w: W * 0.56, h: H, fill: { color: T.bg, ...tr(8) }, line: { type: 'none' } });
    }
    c.addText(f.mavzu || '', { x: 0.8, y: 1.2, w: 6.4, h: 2.9, fontFace: font, fontSize: 34, bold: true, color: T.tc, valign: 'bottom', fit: 'shrink', margin: 0 });
    c.addShape(R.roundRect, { x: 0.8, y: 4.3, w: 1.1, h: 0.09, fill: { color: T.ac }, line: { type: 'none' }, rectRadius: 0.04 });
    const who = [];
    if (f.uni) who.push(f.uni);
    if (f.baj) who.push(`${LANG.speaker[S.lg]}: ${f.baj}`);
    if (f.rah) who.push(`${LANG.sup[S.lg]}: ${f.rah}`);
    if (f.sh) who.push(f.sh);
    if (who.length) c.addText(who.join('\n'), { x: 0.8, y: 4.6, w: 6.4, h: 2.3, fontFace: font, fontSize: 16, color: T.fg, valign: 'top', paraSpaceAfter: 4, margin: 0 });

    /* Asosiy slaydlar */
    S.slides.forEach((s, i) => {
      const L = lays[i], sl = p.addSlide(), n = i + 2;
      deco(sl);
      if (L === 'img-r' || L === 'img-l') {
        const px = L === 'img-r' ? W - PW : 0;
        photo(sl, i, px, 0, PW, H);
        sl.addShape(R.rect, { x: L === 'img-r' ? px - 0.12 : PW, y: 0, w: 0.12, h: H, fill: { color: T.ac }, line: { type: 'none' } });
        const tx = L === 'img-r' ? 0.8 : PW + 0.6, tw = W - PW - 1.45;
        title(sl, s.t, tx, tw);
        bullets(sl, s.b, L, { x: tx, y: 2.0, w: tw, h: H - 2.7 });
        footer(sl, n, tx);
      } else if (L === 'cards') {
        title(sl, s.t, 0.8, W - 1.6);
        const k = s.b.length, cols = k === 3 ? 3 : 2, rows = Math.ceil(k / cols), gap = 0.3;
        const cw = (W - 1.6 - gap * (cols - 1)) / cols, ch = Math.min(2.6, (H - 2.9 - gap * (rows - 1)) / rows);
        s.b.forEach((x, j) => {
          const cx = 0.8 + (j % cols) * (cw + gap), cy = 2.1 + Math.floor(j / cols) * (ch + gap);
          sl.addShape(R.roundRect, { x: cx, y: cy, w: cw, h: ch, fill: { color: T.card }, line: { color: T.ac, width: 0.75, ...tr(70) }, rectRadius: 0.12 });
          sl.addShape(R.ellipse, { x: cx + 0.25, y: cy + 0.22, w: 0.5, h: 0.5, fill: { color: T.ac }, line: { type: 'none' } });
          sl.addText(String(j + 1), { x: cx + 0.25, y: cy + 0.22, w: 0.5, h: 0.5, fontFace: font, fontSize: 14, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0 });
          sl.addText(x, { x: cx + 0.25, y: cy + 0.85, w: cw - 0.5, h: ch - 1.0, fontFace: font, fontSize: pt(s.b, L), color: T.fg, valign: 'top', fit: 'shrink', margin: 0 });
        });
        footer(sl, n);
      } else if (L === 'steps') {
        title(sl, s.t, 0.8, W - 1.6);
        const k = s.b.length, colW = (W - 1.6) / k;
        sl.addShape(R.rect, { x: 0.8 + colW / 2, y: 2.72, w: colW * (k - 1), h: 0.06, fill: { color: T.ac }, line: { type: 'none' } });
        s.b.forEach((x, j) => {
          const cx = 0.8 + j * colW + colW / 2;
          sl.addShape(R.ellipse, { x: cx - 0.42, y: 2.33, w: 0.84, h: 0.84, fill: { color: T.tc }, line: { color: T.bg, width: 4 } });
          sl.addText(String(j + 1), { x: cx - 0.42, y: 2.33, w: 0.84, h: 0.84, fontFace: font, fontSize: 18, bold: true, color: T.bg, align: 'center', valign: 'middle', margin: 0 });
          sl.addText(x, { x: cx - colW / 2 + 0.12, y: 3.4, w: colW - 0.24, h: 3.3, fontFace: font, fontSize: pt(s.b, L), color: T.fg, align: 'center', valign: 'top', fit: 'shrink', margin: 0 });
        });
        footer(sl, n);
      } else if (L === 'stat') {
        title(sl, s.t, 0.8, W - 1.6);
        const k = s.k || { v: '', d: '' };
        sl.addShape(R.roundRect, { x: 0.8, y: 2.1, w: 4.4, h: 4.5, fill: { color: T.card }, line: { type: 'none' }, rectRadius: 0.15 });
        sl.addShape(R.rect, { x: 0.8, y: 6.48, w: 4.4, h: 0.12, fill: { color: T.ac }, line: { type: 'none' } });
        sl.addText(k.v, { x: 0.9, y: 2.5, w: 4.2, h: 1.9, fontFace: font, fontSize: 60, bold: true, color: T.tc, align: 'center', valign: 'middle', fit: 'shrink', margin: 0 });
        sl.addText(k.d, { x: 1.1, y: 4.45, w: 3.8, h: 1.8, fontFace: font, fontSize: 15, color: T.fg, align: 'center', valign: 'top', margin: 0 });
        bullets(sl, s.b, L, { x: 5.6, y: 2.1, w: W - 6.4, h: 4.6 });
        footer(sl, n);
      } else {
        title(sl, s.t, 0.8, W - 1.6);
        bullets(sl, s.b, L, { x: 0.8, y: 2.1, w: W - 1.8, h: H - 2.8 });
        footer(sl, n);
      }
      if (s.n) sl.addNotes(s.n);
    });

    /* Yakuniy slayd */
    const e = p.addSlide();
    deco(e, { noCircles: hasCoverImg() });
    if (hasCoverImg()) {
      photo(e, 'cover', 0, 0, W, H);
      e.addShape(R.rect, { x: 0, y: 0, w: W, h: H, fill: { color: T.bg, ...tr(28) }, line: { type: 'none' } });
    }
    e.addText(LANG.thanks[S.lg], { x: 1, y: 2.3, w: W - 2, h: 2.2, fontFace: font, fontSize: 42, bold: true, color: T.tc, align: 'center', valign: 'middle' });
    e.addShape(R.roundRect, { x: W / 2 - 0.6, y: 4.6, w: 1.2, h: 0.09, fill: { color: T.ac }, line: { type: 'none' }, rectRadius: 0.04 });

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
  setOn('#tqTheme button', Object.keys(THEMES).indexOf(S.theme));
  readForm();
  render();
})();
