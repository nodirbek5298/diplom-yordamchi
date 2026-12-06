/* Taqdimot: AI bilan slaydlar yaratish, tahrirlash va PowerPoint / PDF ga saqlash */
'use strict';

(() => {
  const K = 'tq1';
  const PPTX_CDN = [
    'https://cdn.jsdelivr.net/npm/pptxgenjs@4.0.1/dist/pptxgen.bundle.js',
    'https://unpkg.com/pptxgenjs@4.0.1/dist/pptxgen.bundle.js'
  ];
  /* Ranglar: fon, sarlavha, matn, urg'u */
  const THEMES = {
    naqsh:  { bg: '0B2A4A', tc: 'D4A72C', fg: 'FFFFFF', ac: '0E8A94' },
    oq:     { bg: 'FFFFFF', tc: '0B2A4A', fg: '1D2B3A', ac: '0E8A94' },
    qogoz:  { bg: 'F8F3E6', tc: '0E8A94', fg: '1D2B3A', ac: 'B3352B' },
    yashil: { bg: '0F3D2E', tc: 'F5D76E', fg: 'FFFFFF', ac: '3FB68B' }
  };
  const FORM = { mavzu: 'tqMavzu', n: 'tqN', tur: 'tqTur', baj: 'tqBaj', rah: 'tqRah', uni: 'tqUni', sh: 'tqSh', extra: 'tqExtra' };

  let S = store.get(K, null) || { f: {}, lg: 0, theme: 'naqsh', slides: [], ctx: '' };
  let busy = false;

  const save = () => store.set(K, S);
  const status = m => $('tqStatus').textContent = m;
  function readForm() { Object.entries(FORM).forEach(([k, id]) => S.f[k] = $(id).value); }
  function fillForm() { Object.entries(FORM).forEach(([k, id]) => { if (S.f[k] != null && S.f[k] !== '') $(id).value = S.f[k]; }); }

  /* ---------- Tanlovlar ---------- */
  function setOn(sel, i) { $$(sel).forEach((b, j) => b.classList.toggle('on', i === j)); }
  $$('#tqLg button').forEach((b, i) => b.addEventListener('click', () => { S.lg = i; setOn('#tqLg button', i); save(); render(); }));
  $$('#tqTheme button').forEach((b, i) => b.addEventListener('click', () => { S.theme = b.dataset.t; setOn('#tqTheme button', i); save(); render(); }));
  Object.values(FORM).forEach(id => $(id).addEventListener('input', () => { readForm(); save(); renderFrame(); }));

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
    const out = []; let cur = null;
    String(t).replace(/\*\*/g, '').split('\n').forEach(raw => {
      const l = raw.trim().replace(/^#+\s*/, ''); if (!l) return;
      let m;
      if ((m = l.match(/^(?:S|SLAYD|SLIDE|С|СЛАЙД)\s*\d*\s*[|:]\s*(.+)$/i))) { cur = { t: m[1].trim(), b: [], n: '' }; out.push(cur); return; }
      if (!cur) return;
      if ((m = l.match(/^(?:N|IZOH|NOTE|NOTES|И|ИЗОҲ)\s*[|:]\s*(.+)$/i))) { cur.n = m[1].trim(); return; }
      if ((m = l.match(/^(?:[-•*–—]|\d+[.)])\s*(.+)$/))) { cur.b.push(m[1].trim()); return; }
      if (cur.b.length < 6) cur.b.push(l);
    });
    return out.filter(s => s.t);
  }

  const FMT = `Format qat'iy (boshqa hech narsa yozma):\nS|slayd sarlavhasi\n- punkt\n- punkt\n- punkt\nN|ma'ruzachi uchun izoh (1-2 gap)`;

  function baseCtx() {
    const f = S.f;
    return `Taqdimot mavzusi: "${f.mavzu}". Maqsad: ${f.tur}.` +
      (S.ctx ? ` Diplom ishining xulosasidan parcha (asos sifatida foydalan): ${S.ctx}` : '');
  }

  /* ---------- Yaratish ---------- */
  function setBusy(on) {
    busy = on;
    ['tqGo', 'tqPptx', 'tqAdd'].forEach(id => $(id).disabled = on);
    $$('#slides .sl-bar button').forEach(b => b.disabled = on);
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
        `Birinchi slayd — mavzuning dolzarbligi, keyin maqsad va vazifalar, so'ng asosiy mazmun va natijalar, oxirgisi — xulosa va takliflar. ` +
        `Har slaydda 3-5 ta qisqa punkt (har biri 15 so'zdan oshmasin), aniq fakt va raqamlar bilan.\n\n${FMT}\n\nS|...`,
        { lang: S.lg, extra: S.f.extra.trim() });
      const sl = parse(t);
      if (sl.length < 2) throw new Error(`AI javobini tushunib bo'lmadi. Qayta urinib ko'ring.`);
      S.slides = sl.slice(0, n);
      save(); render();
      status(`✅ ${S.slides.length + 2} ta slayd tayyor (titul va yakuniy slayd bilan). Tekshirib, tahrirlang.`);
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
      const r = parse(t)[0];
      if (!r || !r.b.length) throw new Error(`AI javobini tushunib bo'lmadi. Qayta urinib ko'ring.`);
      S.slides[i] = r; save(); render();
      status(`✅ ${i + 2}-slayd qayta yozildi.`);
    } catch (e) { status('❌ ' + e.message); }
    setBusy(false);
  }

  /* ---------- Ko'rinish ---------- */
  const fsClass = b => { const n = b.join(' ').length; return n > 520 ? 'font-size:1.8cqw' : n > 380 ? 'font-size:2.1cqw' : ''; };

  function coverHtml() {
    const f = S.f, who = [];
    if (f.uni) who.push(`<p>${esc(f.uni)}</p>`);
    if (f.baj) who.push(`<p>${LANG.speaker[S.lg]}: <b>${esc(f.baj)}</b></p>`);
    if (f.rah) who.push(`<p>${LANG.sup[S.lg]}: <b>${esc(f.rah)}</b></p>`);
    if (f.sh) who.push(`<p>${esc(f.sh)}</p>`);
    return `<div class="sl-bar"><span>1 · Titul (mavzu va ismlar yuqoridagi formadan olinadi)</span></div>` +
      `<div class="slide cover th-${S.theme}"><div class="in"><h3>${esc(f.mavzu || 'Taqdimot mavzusi')}</h3><div class="who">${who.join('')}</div></div></div>`;
  }
  function endHtml() {
    return `<div class="sl-bar"><span>${S.slides.length + 2} · Yakuniy slayd</span></div>` +
      `<div class="slide end th-${S.theme}"><div class="in"><h3>${LANG.thanks[S.lg]}</h3></div></div>`;
  }

  function render() {
    $('tqResult').hidden = !S.slides.length;
    if (!S.slides.length) { $('slides').innerHTML = ''; return; }
    let h = `<div class="sl-wrap" id="slCover">${coverHtml()}</div>`;
    S.slides.forEach((s, i) => {
      h += `<div class="sl-wrap" data-i="${i}"><div class="sl-bar"><span>${i + 2}-slayd</span>` +
        `<button type="button" data-a="up" title="Yuqoriga" ${i ? '' : 'disabled'}>↑</button>` +
        `<button type="button" data-a="re" title="Qayta yozish">↻</button>` +
        `<button type="button" data-a="del" title="O'chirish">✕</button></div>` +
        `<div class="slide th-${S.theme}"><div class="in"><h3 contenteditable="true">${esc(s.t)}</h3>` +
        `<ul contenteditable="true" style="${fsClass(s.b)}">${(s.b.length ? s.b : ['']).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` +
        `<span class="num">${i + 2}</span></div>` +
        `<textarea class="sl-notes" rows="2" placeholder="Ma'ruzachi izohi (slaydda ko'rinmaydi)">${esc(s.n || '')}</textarea></div>`;
    });
    h += `<div class="sl-wrap" id="slEnd">${endHtml()}</div>`;
    $('slides').innerHTML = h;
  }
  /* Faqat titul va yakuniy slaydni yangilash (forma o'zgarganda tahrir fokusini buzmaslik uchun) */
  function renderFrame() {
    if (!S.slides.length) return;
    $('slCover').innerHTML = coverHtml();
    $('slEnd').innerHTML = endHtml();
  }

  /* Slayddagi tahrirlarni saqlash */
  $('slides').addEventListener('input', e => {
    const w = e.target.closest('.sl-wrap[data-i]'); if (!w) return;
    const s = S.slides[+w.dataset.i];
    s.t = w.querySelector('h3').innerText.trim();
    const ul = w.querySelector('ul');
    s.b = ul.innerText.split('\n').map(x => x.trim()).filter(Boolean);
    ul.setAttribute('style', fsClass(s.b));
    s.n = w.querySelector('.sl-notes').value;
    save();
  });
  $('slides').addEventListener('click', e => {
    const b = e.target.closest('.sl-bar button'); if (!b || busy) return;
    const i = +b.closest('.sl-wrap').dataset.i;
    if (b.dataset.a === 're') regen(i);
    if (b.dataset.a === 'del' && confirm(`${i + 2}-slayd o'chirilsinmi?`)) { S.slides.splice(i, 1); save(); render(); }
    if (b.dataset.a === 'up' && i > 0) { [S.slides[i - 1], S.slides[i]] = [S.slides[i], S.slides[i - 1]]; save(); render(); }
  });
  $('tqAdd').addEventListener('click', () => { S.slides.push({ t: 'Yangi slayd', b: ['Birinchi punkt', 'Ikkinchi punkt'], n: '' }); save(); render(); });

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

  async function toPptx() {
    const P = await loadPptx();
    const T = THEMES[S.theme] || THEMES.naqsh, f = S.f;
    const p = new P();
    p.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5 dyuym
    p.title = f.mavzu || 'Taqdimot';
    if (f.baj) p.author = f.baj;
    const W = 13.333, H = 7.5, font = 'Arial';
    const deco = s => {
      s.background = { color: T.bg };
      s.addShape(p.ShapeType.rect, { x: 0, y: 0, w: 0.18, h: H, fill: { color: T.ac }, line: { color: T.ac } });
      s.addShape(p.ShapeType.rect, { x: 0, y: H - 0.2, w: W, h: 0.2, fill: { color: T.ac }, line: { color: T.ac } });
      s.addShape(p.ShapeType.rect, { x: 0.18, y: H - 0.2, w: 2.2, h: 0.2, fill: { color: T.tc }, line: { color: T.tc } });
    };

    const c = p.addSlide(); deco(c);
    c.addText(f.mavzu || '', { x: 1, y: 1.3, w: W - 2, h: 2.6, fontFace: font, fontSize: 36, bold: true, color: T.tc, align: 'center', valign: 'middle', fit: 'shrink' });
    const who = [];
    if (f.uni) who.push(f.uni);
    if (f.baj) who.push(`${LANG.speaker[S.lg]}: ${f.baj}`);
    if (f.rah) who.push(`${LANG.sup[S.lg]}: ${f.rah}`);
    if (f.sh) who.push(f.sh);
    if (who.length) c.addText(who.join('\n'), { x: 1, y: 4.2, w: W - 2, h: 2.4, fontFace: font, fontSize: 18, color: T.fg, align: 'center', valign: 'top', paraSpaceAfter: 4 });

    S.slides.forEach((s, i) => {
      const sl = p.addSlide(); deco(sl);
      sl.addText(s.t, { x: 0.7, y: 0.35, w: W - 1.4, h: 1.2, fontFace: font, fontSize: 30, bold: true, color: T.tc, valign: 'middle', fit: 'shrink' });
      const n = s.b.join(' ').length, fs = n > 520 ? 16 : n > 380 ? 18 : 22;
      if (s.b.length) sl.addText(s.b.map(x => ({ text: x, options: { bullet: { indent: 22 }, breakLine: true } })),
        { x: 0.8, y: 1.7, w: W - 1.6, h: H - 2.3, fontFace: font, fontSize: fs, color: T.fg, valign: 'top', paraSpaceAfter: 10 });
      sl.addText(String(i + 2), { x: W - 1.2, y: H - 0.65, w: 0.8, h: 0.35, fontFace: font, fontSize: 12, color: T.fg, align: 'right' });
      if (s.n) sl.addNotes(s.n);
    });

    const e = p.addSlide(); deco(e);
    e.addText(LANG.thanks[S.lg], { x: 1, y: 2.4, w: W - 2, h: 2.2, fontFace: font, fontSize: 40, bold: true, color: T.tc, align: 'center', valign: 'middle' });
    await p.writeFile({ fileName: 'taqdimot.pptx' });
  }

  $('tqPptx').addEventListener('click', async () => {
    const b = $('tqPptx'), t = b.textContent;
    b.disabled = true; b.textContent = '⏳ Tayyorlanmoqda...';
    try { await toPptx(); }
    catch (e) { console.error(e); alert(`PowerPoint faylini tayyorlab bo'lmadi (internet kerak). PDF orqali saqlashingiz mumkin.`); }
    b.disabled = false; b.textContent = t;
  });

  /* ---------- PDF: har bir slayd alohida albom sahifada ---------- */
  $('tqPdf').addEventListener('click', () => {
    const st = document.createElement('style');
    st.textContent = '@page{size:A4 landscape;margin:0}';
    document.head.appendChild(st);
    document.body.classList.add('print-slides');
    const done = () => { document.body.classList.remove('print-slides'); st.remove(); removeEventListener('afterprint', done); };
    addEventListener('afterprint', done);
    print();
  });

  /* ---------- Boshlang'ich holat ---------- */
  fillForm();
  setOn('#tqLg button', S.lg);
  setOn('#tqTheme button', Object.keys(THEMES).indexOf(S.theme));
  readForm();
  render();
})();
