/* Asosiy dastur: qadamlar, reja, yozish jarayoni, saqlash */
'use strict';

(() => {
  const FF = ['mavzu', 'fan', 'bet', 'extra', 'nb', 'np', 'vaz', 'uni', 'fak', 'gur', 'baj', 'rah', 'sh', 'nt', 'nc', 'ri', 'rr', 'fs', 'lh'];
  const K_FORM = 'frm4', K_CACHE = 'ck4', K_DOC = 'doc4';

  let D = 0, LG = 0, step = 1, PM = '', running = false, WL = null;
  let C = { s: '', x: {} };

  const val = id => $(id).value;
  const fields = () => Object.fromEntries(FF.map(i => [i, val(i)]));
  const extra = () => val('extra').trim();
  const askAI = p => AI.ask(p, { lang: LG, extra: extra() });

  /* ---------- Tanlov tugmalari (til, titul dizayni) ---------- */
  function setPick(id, v) { $$('#' + id + ' button').forEach((x, j) => x.classList.toggle('on', v === j)); }
  function pick(id, k) {
    $$('#' + id + ' button').forEach((b, i) => b.addEventListener('click', () => { k(i); setPick(id, i); save(); coverPreview(); }));
  }
  pick('lg', i => LG = i);
  pick('dz', i => D = i);

  /* ---------- Qadamlar ---------- */
  function go(n) {
    if (n >= 2 && !val('mavzu').trim()) { alert('Avval mavzuni kiriting'); n = 1; }
    else if (n >= 3 && !readPlan()) { n = 2; if (!$('plan').children.length) genPlan(); }
    step = n;
    $$('.pg').forEach((s, i) => s.hidden = i + 1 !== n);
    $$('#st button').forEach((b, i) => { b.classList.toggle('on', i + 1 === n); b.classList.toggle('ok', i + 1 < n); });
    if (n === 3) coverPreview();
    scrollTo(0, 0);
    save();
  }
  $$('[data-go]').forEach(b => b.addEventListener('click', () => go(+b.dataset.go)));
  $$('#st button').forEach(b => b.addEventListener('click', () => {
    const s = +b.dataset.s;
    if (s === 2) toPlan(); else go(s);
  }));

  /* ---------- Reja ---------- */
  const shape = () => ({ nb: +val('nb'), np: +val('np') });
  const planFits = pl => pl && pl.b.length === shape().nb && pl.p.every(x => x.length === shape().np);

  function defaultPlan() {
    const { nb, np } = shape();
    return { b: Array.from({ length: nb }, (_, i) => `${i + 1}-bob nomi`), p: Array.from({ length: nb }, (_, i) => Array.from({ length: np }, (_, j) => `${i + 1}.${j + 1}-paragraf nomi`)) };
  }

  function readPlan() {
    const bs = $$('#plan input[data-b]:not([data-p])');
    if (!bs.length) return null;
    const pl = { b: [], p: [] };
    bs.forEach((inp, i) => {
      pl.b.push(inp.value.trim() || `${i + 1}-bob`);
      pl.p.push($$(`#plan input[data-b="${i}"][data-p]`).map((x, j) => x.value.trim() || `${i + 1}.${j + 1}-paragraf`));
    });
    return pl;
  }

  function renderPlan(pl) {
    let h = '';
    pl.b.forEach((t, i) => {
      h += `<div class="pi"><small>${i + 1}-BOB</small><input data-b="${i}" value="${esc(t)}"></div>`;
      pl.p[i].forEach((q, j) => h += `<div class="pi ind"><small>${i + 1}.${j + 1}-paragraf</small><input data-b="${i}" data-p="${j}" value="${esc(q)}"></div>`);
    });
    $('plan').innerHTML = h;
  }
  $('plan').addEventListener('input', save);

  async function genPlan() {
    const m = val('mavzu').trim(), { nb, np } = shape();
    PM = m;
    $('pst').textContent = 'Reja tuzilmoqda...';
    $('plan').innerHTML = '';
    $('nx2').disabled = true; $('rePlan').disabled = true;
    let fmt = '';
    for (let b = 1; b <= nb; b++) { fmt += `B${b}|${b}-bob nomi\n`; for (let p = 1; p <= np; p++) fmt += `P${b}.${p}|paragraf nomi\n`; }
    try {
      const t = await askAI(`${extra() ? `Foydalanuvchi talablari (rejada albatta hisobga ol): ${extra()}\n\n` : ''}"${m}" mavzusida diplom ishi uchun ${nb} bob, har bobda ${np} paragrafdan iborat reja tuz. Birinchi bob nazariy, keyingilari amaliy-tahliliy bo'lsin. Aniq shu formatda, har qatorda bittadan, boshqa hech narsa yozma:\n${fmt}`);
      const nm = {};
      t.split('\n').forEach(l => { const x = l.trim().match(/^([BP]\d(?:\.\d)?)\s*\|\s*(.+)$/); if (x) nm[x[1]] = x[2].replace(/[*#]/g, '').trim(); });
      const pl = defaultPlan();
      pl.b = pl.b.map((d, i) => nm['B' + (i + 1)] || d);
      pl.p = pl.p.map((ps, i) => ps.map((d, j) => nm[`P${i + 1}.${j + 1}`] || d));
      renderPlan(pl);
      $('pst').textContent = `Reja tayyor. Xohlasangiz, nomlarni o'zgartiring.`;
    } catch (e) {
      // AI javob bermasa ham foydalanuvchi qotib qolmasin: rejani qo'lda yozish mumkin
      renderPlan(defaultPlan());
      $('pst').textContent = `❌ ${e.message} Rejani qo'lda yozishingiz yoki «Qayta tuzish»ni bosishingiz mumkin.`;
    }
    $('nx2').disabled = false; $('rePlan').disabled = false;
    save();
  }
  $('rePlan').addEventListener('click', genPlan);

  function toPlan() {
    if (!val('mavzu').trim()) { alert('Mavzuni kiriting'); return; }
    go(2);
    const p = readPlan();
    if (!p || PM !== val('mavzu').trim() || !planFits(p)) genPlan();
  }
  $('toPlan').addEventListener('click', toPlan);

  /* ---------- Saqlash va tiklash ---------- */
  function save() {
    const o = fields();
    o.D = D; o.L = LG; o.pl = readPlan(); o.pm = PM; o.step = step;
    store.set(K_FORM, o);
  }
  FF.forEach(i => $(i).addEventListener('input', () => { save(); if (step === 3) coverPreview(); }));
  $('bet').addEventListener('input', () => $('bv').textContent = val('bet'));

  /* ---------- Titul ---------- */
  const cover = () => Doc.cover(fields(), D, LG);
  function coverPreview() { $('cv').innerHTML = cover(); }

  /* ---------- Ekranni yoqiq ushlab turish ---------- */
  async function wake() {
    try { if ('wakeLock' in navigator && !WL) { WL = await navigator.wakeLock.request('screen'); WL.addEventListener('release', () => WL = null); } } catch (e) { /* qo'llab-quvvatlanmaydi */ }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && running) wake(); });

  /* ---------- Kesh: yozilgan qismlar uzilishda yo'qolmaydi ---------- */
  const sig = () => [val('mavzu').trim(), val('fan').trim(), val('bet'), extra(), LG, val('nt'), val('nc'), val('ri'), val('rr'), JSON.stringify(readPlan())].join('|');
  function loadCache() { C = store.get(K_CACHE, {}); if (!C.x || C.s !== sig()) C = { s: sig(), x: {} }; }
  async function cached(k, fn) {
    if (C.x[k]) return C.x[k];
    const v = await fn();
    C.x[k] = v; store.set(K_CACHE, C);
    return v;
  }
  function forget(k) {
    Object.keys(C.x).forEach(x => { if (x === k || x.startsWith(k + '#') || x === 't_' + k || x === 'c_' + k) delete C.x[x]; });
    store.set(K_CACHE, C);
  }

  /* ---------- Yozish ---------- */
  /* Holat qatori: yozish paytida necha soniya kutilayotgani va qayta urinishlar ko'rinib turadi */
  let stBase = '', stT0 = 0, stNote = '';
  function paint() {
    const sec = Math.round((Date.now() - stT0) / 1000);
    $('lg2').textContent = stBase + (running && sec >= 3 ? ` · ${sec} s` : '') + (running && stNote ? ` (${stNote})` : '');
  }
  const status = m => { stBase = m; stT0 = Date.now(); stNote = ''; paint(); };
  setInterval(() => { if (running) paint(); }, 1000);
  AI.onWait(n => { stNote = n; paint(); });
  const progress = v => { $('pb').style.width = v + '%'; $('pb').parentElement.setAttribute('aria-valuenow', Math.round(v)); };

  function REQ() {
    const q = [];
    if (extra()) q.push(`MUHIM: foydalanuvchining talab va ma'lumotlari (albatta hisobga ol va matnda ishlat): ${extra()}`);
    if (val('rr') === '1') q.push(`Matnda manbalarga kvadrat qavsda havola qo'y, masalan [3], [11] (1 dan 25 gacha raqamlar, adabiyotlar ro'yxatiga mos).`);
    q.push(`Ilmiy-rasmiy uslub, aniq fakt va raqamlar, O'zbekiston amaliyotidan misollar, takrorlarsiz, belgi va ro'yxatsiz uzluksiz paragraflar.`);
    return q.join(' ');
  }

  /* Yozish uchun umumiy sozlamalar */
  function context() {
    const pl = readPlan();
    const ST = val('ri') === '1';
    const tw = (+val('bet')) * 280;
    const A = Doc.items(pl, tw, LG);
    const { T, C: CS } = Doc.placement(pl, +val('nt'), +val('nc'));
    const parts = a => a.k === 'kirish' && ST ? 1 : Math.max(1, Math.ceil(a.W / 500));
    const words = a => a.k === 'kirish' && ST ? 900 : a.W;
    const steps = a => a.h === 1 ? 0 : a.k === 'ad' ? 1 : parts(a) + (T.has(a.k) ? 1 : 0) + (CS.has(a.k) ? 1 : 0);
    return { pl, A, T, CS, ST, parts, words, steps, m: val('mavzu').trim(), f: val('fan').trim() || 'umumiy' };
  }

  /* Bitta bo'limni yozib, uning HTML ini qaytaradi. tick() — har bir AI so'rovidan keyin */
  async function writeItem(a, X, tick) {
    const tag = a.h ? 'h2' : 'h3', head = `<${tag}${a.h ? ' class="pb"' : ''}>${esc(a.t)}</${tag}>`;
    if (a.k === 'ad') {
      const t = await cached('ad', () => askAI(`${REQ()}\n\n"${X.m}" mavzusi bo'yicha 25 ta adabiyot ro'yxati tuz: avval O'zbekiston qonunlari va Prezident farmonlari, keyin darsliklar, so'ng ilmiy maqolalar. Faqat haqiqatan mavjud, tanilgan manbalarni yoz. Har qator raqamsiz, alohida.`));
      tick();
      return `<section data-k="ad">${head}${Doc.refs(t)}</section>`;
    }
    const parts = X.parts(a), W = X.words(a);
    const intro = a.k === 'kirish' && X.ST ? ` Kirish quyidagi tuzilishda bo'lsin, har bir band yangi paragrafda va o'z nomi bilan boshlansin: Mavzuning dolzarbligi; Tadqiqotning maqsadi; Tadqiqotning vazifalari (4-5 ta); Tadqiqot obyekti; Tadqiqot predmeti; Tadqiqot metodlari; Ishning ilmiy yangiligi; Ishning amaliy ahamiyati; Ishning tuzilishi.` : '';
    let html = '', prev = '';
    for (let k = 1; k <= parts; k++) {
      const t = await cached(a.k + '#' + k, () => askAI(`${REQ()}\n\nDiplom ishi mavzusi: "${X.m}". Fan: ${X.f}. Bo'lim: "${a.t}". Taxminan ${Math.round(W / parts)} so'z yoz (${k}/${parts}-qism).${prev ? ` Oldingi qism oxiri: "${prev}". Takrorlamasdan davom ettir.` : ''}${intro}`));
      html += Doc.clean(t);
      prev = t.slice(-250).replace(/\n/g, ' ');
      tick();
    }
    if (X.T.has(a.k)) {
      status(`Jadval tuzilmoqda: ${a.t}`);
      const t = await cached('t_' + a.k, () => askAI(`Diplom ishi mavzusi: "${X.m}". Bo'lim: "${a.t}". Shu bo'lim uchun 1 ta ilmiy jadval tuz (mantiqiy, real ko'rinishdagi ma'lumotlar, yillar yoki ko'rsatkichlar bo'yicha). Format qat'iy: 1-qator: NOM|jadval nomi. Keyingi qatorlar: ustunlarni | bilan ajrat, 1-qator ustun sarlavhalari. 4-7 qator, 3-5 ustun. Boshqa hech narsa yozma.`));
      const r = Doc.parseTable(t); if (r) html += Doc.renderTable(r, 0, LG);
      tick();
    }
    if (X.CS.has(a.k)) {
      status(`Diagramma tuzilmoqda: ${a.t}`);
      const t = await cached('c_' + a.k, () => askAI(`Diplom ishi mavzusi: "${X.m}". Bo'lim: "${a.t}". Shu bo'lim uchun 1 ta ustunli diagramma ma'lumotlarini tuz (mantiqiy, real ko'rinishdagi). Format qat'iy: 1-qator: NOM|diagramma nomi. Keyingi 5-7 qator: yorliq|son (faqat raqam, birlik yozma). Boshqa hech narsa yozma.`));
      const r = Doc.parseChart(t); if (r) html += Doc.renderChart(r, 0, LG);
      tick();
    }
    return `<section data-k="${a.k}">${head}${html}</section>`;
  }

  function mark(k, cls, icon) {
    const li = $('c_' + k); if (!li) return;
    li.className = cls; li.querySelector('.i').textContent = icon;
  }

  function checklist(A, done) {
    $('ck').innerHTML = A.filter(a => a.h !== 1).map(a =>
      `<li id="c_${a.k}" class="${done ? 'do' : ''}"><span class="i">${done ? '✓' : '○'}</span><span class="t">${esc(a.t)}</span>` +
      `<button type="button" class="re" data-k="${a.k}" title="Shu bo'limni qayta yozish" ${done ? '' : 'hidden'}>↻</button></li>`).join('');
  }

  function busy(on) {
    running = on;
    $('gb').disabled = on;
    $$('#ck .re').forEach(b => b.disabled = on);
    if (on) wake(); else { try { WL && WL.release(); } catch (e) { /* */ } WL = null; }
  }

  function stats() {
    const d = $('doc'), w = d.innerText.split(/\s+/).filter(Boolean).length;
    const n = Doc.renumber(d, LG);
    $('stat').textContent = `📄 Taxminan ${w} so'z ≈ ${Math.round(w / 280)} bet. Jadval: ${n.t} ta, diagramma: ${n.c} ta.`;
    $('stat').hidden = false;
  }

  function showDoc() {
    const d = $('doc');
    d.style.fontSize = val('fs') + 'pt';
    d.style.lineHeight = val('lh');
    d.hidden = false;
    $('dl').hidden = false;
    $$('#ck .re').forEach(b => b.hidden = false);
    stats();
  }

  async function run() {
    const pl = readPlan(); if (!pl) { go(2); return; }
    save(); loadCache();
    const X = context();
    const tot = X.A.reduce((s, a) => s + X.steps(a), 0) || 1;
    let dn = 0;
    const tick = () => progress(Math.min(98, ++dn / tot * 100));
    checklist(X.A, false);
    $('dl').hidden = true; $('doc').hidden = true; $('stat').hidden = true; $('saved').hidden = true;
    busy(true);
    try {
      let secs = [];
      for (let at = 0; at < 4; at++) {
        try {
          dn = 0; secs = [];
          for (const a of X.A) {
            if (a.h === 1) { secs.push(`<h2 class="pb">${esc(a.t)}</h2>`); continue; }
            mark(a.k, 'wk', '⏳'); status(`Yozilmoqda: ${a.t}`);
            secs.push(await writeItem(a, X, tick));
            mark(a.k, 'do', '✓');
          }
          break;
        } catch (er) {
          if (at === 3) throw er;
          status('Uzilish. Qayta urinilmoqda...');
          await sleep(6000);
        }
      }
      const toc = X.A.map(a => a.h ? `<p style="text-indent:0"><b>${esc(a.t)}</b></p>` : `<p style="text-indent:0;margin-left:24px">${esc(a.t)}</p>`).join('');
      $('doc').innerHTML = cover() + `<h2 class="pb">${LANG.toc[LG]}</h2>` + toc + secs.join('');
      showDoc();
      saveDoc();
      progress(100);
      status(`✅ Tayyor! Matnni tekshiring, kerak bo'lsa shu yerda tahrirlang, so'ng yuklab oling.`);
      C.done = 1; store.set(K_CACHE, C);
      $('gb').textContent = '↻ Hammasini qayta yozish';
    } catch (er) {
      status('❌ ' + er.message);
      $('gb').textContent = '▶ Davom ettirish';
    }
    busy(false);
  }

  /* Bitta bo'limni qayta yozish — boshqa bo'limlardagi qo'lda tahrirlar saqlanib qoladi */
  async function regen(k) {
    if (running) return;
    const sec = $('doc').querySelector(`section[data-k="${k}"]`);
    if (!sec) { alert(`Bu bo'lim hujjatda topilmadi. Hammasini qayta yozing.`); return; }
    if (!confirm(`Shu bo'lim qayta yoziladi va undagi qo'lda qilingan tahrirlar o'chadi. Davom etilsinmi?`)) return;
    loadCache();
    const X = context(), a = X.A.find(x => x.k === k);
    if (!a) return;
    forget(k);
    const tot = X.steps(a) || 1; let dn = 0;
    busy(true); progress(0);
    mark(k, 'wk', '⏳'); status(`Qayta yozilmoqda: ${a.t}`);
    try {
      const html = await writeItem(a, X, () => progress(++dn / tot * 100));
      sec.outerHTML = html;
      mark(k, 'do', '✓');
      stats(); saveDoc();
      status(`✅ «${a.t}» qayta yozildi.`);
    } catch (er) {
      mark(k, 'er', '✕');
      status('❌ ' + er.message);
    }
    progress(100);
    busy(false);
  }

  $('gb').addEventListener('click', () => {
    if (!$('doc').hidden && !confirm(`Butun ish qaytadan yig'iladi va qo'lda qilingan tahrirlar o'chadi. Davom etilsinmi?`)) return;
    run();
  });
  $('ck').addEventListener('click', e => { const b = e.target.closest('.re'); if (b) regen(b.dataset.k); });

  /* ---------- Hujjatni tahrirlash va saqlash ---------- */
  let saveT = 0;
  function saveDoc() {
    const ok = store.set(K_DOC, { s: sig(), html: $('doc').innerHTML });
    $('saved').hidden = false;
    $('saved').textContent = ok ? '✓ Tahrirlar saqlandi' : `⚠ Brauzer xotirasi to'ldi — tahrirlar saqlanmadi. Yuklab oling.`;
  }
  $('doc').addEventListener('input', () => { clearTimeout(saveT); saveT = setTimeout(() => { saveDoc(); stats(); }, 800); });

  /* ---------- Yuklab olish ---------- */
  const fmt = () => ({ fs: +val('fs'), lh: +val('lh') });
  $('dDocx').addEventListener('click', async () => {
    const b = $('dDocx'), t = b.textContent;
    b.disabled = true; b.textContent = '⏳ Tayyorlanmoqda...';
    try { await Export.asDocx($('doc'), fmt()); }
    catch (e) {
      console.error(e);
      if (confirm(`.docx tayyorlab bo'lmadi (internet kerak). O'rniga eski .doc formatida yuklansinmi?`)) Export.asDoc($('doc'), fmt());
    }
    b.disabled = false; b.textContent = t;
  });
  $('dDoc').addEventListener('click', () => Export.asDoc($('doc'), fmt()));
  $('dPdf').addEventListener('click', () => print());
  ['fs', 'lh'].forEach(i => $(i).addEventListener('change', () => { $('doc').style.fontSize = val('fs') + 'pt'; $('doc').style.lineHeight = val('lh'); }));

  /* ---------- AI kaliti ---------- */
  $('gear').addEventListener('click', () => { const s = $('set'); s.hidden = !s.hidden; $('gear').setAttribute('aria-expanded', String(!s.hidden)); });
  $('kSave').addEventListener('click', () => {
    const k = val('kk').trim();
    if (!k) { alert('Kalitni kiriting'); return; }
    if (AI.saveKey(val('kp'), k)) { $('kk').value = ''; $('kn').textContent = '✅ Kalit saqlandi (' + val('kp') + ').'; }
    else alert('Brauzer saqlashga ruxsat bermadi');
  });
  $('kDel').addEventListener('click', () => { AI.delKey(); $('kk').value = ''; $('kn').textContent = `Kalit o'chirildi. Tekin AI ishlatiladi.`; });

  /* ---------- Yarim qolgan ish ---------- */
  $('rsBtn').addEventListener('click', () => { $('bn').hidden = true; go(4); run(); });
  $('rxBtn').addEventListener('click', () => { store.del(K_CACHE); C = { s: '', x: {} }; $('bn').hidden = true; });

  /* ---------- Ishga tushirish: saqlangan holatni tiklash ---------- */
  (function init() {
    const s = AI.getKey();
    if (s.k) { $('kp').value = s.p; $('kn').textContent = '✅ Saqlangan kalit bor (' + s.p + ').'; }

    const o = store.get(K_FORM, null) || store.get('frm3', {}); // eski versiyadan ko'chirish
    FF.forEach(i => { if (o[i] != null && o[i] !== '') $(i).value = o[i]; });
    $('bv').textContent = val('bet');
    D = o.D || 0; LG = o.L || 0; PM = o.pm || '';
    setPick('dz', D); setPick('lg', LG);
    if (o.pl && o.pl.b) {
      renderPlan(o.pl);
      // eski versiyada boblar/paragraflar soni sozlanmagan edi
      if (o.nb == null) { $('nb').value = String(o.pl.b.length); $('np').value = String(o.pl.p[0].length); }
    }

    const d = store.get(K_DOC, null);
    if (d && d.html && d.s === sig()) {
      $('doc').innerHTML = d.html;
      const X = context();
      checklist(X.A, true);
      showDoc();
      $('saved').hidden = false;
      $('gb').textContent = '↻ Hammasini qayta yozish';
      status('Oldingi ishingiz tiklandi.');
      progress(100);
    } else {
      const c = store.get(K_CACHE, {});
      const n = Object.keys(c.x || {}).length;
      if (n && !c.done && o.pl && c.s === sig()) {
        $('bm').textContent = `«${val('mavzu').trim()}» — ${n} qism yozilgan.`;
        $('bn').hidden = false;
      }
    }
    go(o.step && o.step <= 4 && val('mavzu').trim() ? o.step : 1);
  })();
})();
