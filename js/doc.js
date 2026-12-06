/* Hujjat tuzilmasi: reja bo'limlari, titul, jadval va diagrammalarni HTML ko'rinishga keltirish */
'use strict';

const Doc = (() => {
  /* Reja → yoziladigan bo'limlar ro'yxati.
     h: 1 = bob sarlavhasi (matnsiz), 2 = katta bo'lim, 3 = adabiyotlar, yo'q = paragraf
     W: so'zlar soni */
  function items(pl, tw, lg) {
    const nPar = pl.p.reduce((s, x) => s + x.length, 0) || 1;
    const a = [{ k: 'kirish', t: LANG.intro[lg], W: tw * .12, h: 2 }];
    pl.b.forEach((bt, b) => {
      a.push({ k: 'b' + b, t: `${LANG.chap[lg](b + 1)} ${bt.toUpperCase()}`, h: 1 });
      pl.p[b].forEach((pt, p) => a.push({ k: `p${b}${p}`, t: `${b + 1}.${p + 1}. ${pt}`, W: tw * .72 / nPar }));
    });
    a.push({ k: 'xul', t: LANG.concl[lg], W: tw * .05, h: 2 },
           { k: 'tak', t: LANG.recs[lg], W: tw * .03, h: 2 },
           { k: 'ad', t: LANG.refs[lg], h: 3 });
    return a;
  }

  /* Jadval va diagrammalar qaysi paragraflarga tushadi: avval amaliy boblar (2, 3), so'ng 1-bob */
  function placement(pl, nt, nc) {
    const order = [];
    for (let b = 1; b < pl.b.length; b++) pl.p[b].forEach((_, p) => order.push(`p${b}${p}`));
    pl.p[0].forEach((_, p) => order.push(`p0${p}`));
    // Diagrammalar jadvallardan bir qadam siljib joylashadi — bir joyga to'planib qolmasin
    const rot = order.length > 1 ? order.slice(1).concat(order[0]) : order;
    return { T: new Set(order.slice(0, nt)), C: new Set(rot.slice(0, nc)) };
  }

  /* AI javobidagi "a | b | c" qatorlarini ajratib olish */
  function lines(t) {
    return String(t).replace(/[*#`]/g, '').split('\n').map(x => x.trim())
      .filter(x => x.includes('|') && !/^[-:| ]+$/.test(x))
      .map(l => { const c = l.split('|').map(x => x.trim()); if (c[0] === '') c.shift(); if (c.length && c[c.length - 1] === '') c.pop(); return c; });
  }
  const isTitle = c => /^(NOM|НОМ|NAME|НАЗВАНИЕ|TITLE)$/i.test(c[0]);

  function parseTable(t) {
    let title = ''; const rows = [];
    lines(t).forEach(c => { if (isTitle(c)) title = c.slice(1).join(' '); else rows.push(c); });
    if (rows.length < 3 || rows[0].length < 2) return null;
    const n = rows[0].length;
    return { title, rows: rows.map(r => { const q = r.slice(0, n); while (q.length < n) q.push(''); return q; }) };
  }

  function parseChart(t) {
    let title = ''; const it = [];
    lines(t).forEach(c => {
      if (isTitle(c)) { title = c.slice(1).join(' '); return; }
      if (c.length >= 2) {
        const v = parseFloat(String(c[1]).replace(/\s/g, '').replace(',', '.').replace(/[^\d.\-]/g, ''));
        if (!isNaN(v) && v > 0) it.push([c[0], v, c[1]]);
      }
    });
    return it.length >= 3 ? { title, it } : null;
  }

  function renderTable(r, n, lg) {
    return `<p class="cap" data-kind="t" data-title="${esc(r.title)}" style="text-indent:0;text-align:right"><i>${LANG.table[lg](n, esc(r.title))}</i></p>` +
      `<table class="dt" border="1" cellspacing="0" cellpadding="5" style="border-collapse:collapse;width:100%;font-size:12pt">` +
      r.rows.map((x, i) => '<tr>' + x.map(c => i ? `<td>${esc(c)}</td>` : `<th bgcolor="#e8f1f2">${esc(c)}</th>`).join('') + '</tr>').join('') +
      `</table><p class="src" style="text-indent:0;font-size:11pt"><i>${LANG.src[lg]}</i></p>`;
  }

  /* Diagramma Word (.doc) da ham ko'rinishi uchun jadval asosida chiziladi;
     .docx eksportida data-chart dan haqiqiy rasm yasaladi */
  function renderChart(r, n, lg) {
    const mx = Math.max(...r.it.map(x => x[1]));
    const data = esc(JSON.stringify({ title: r.title, it: r.it }));
    return `<div class="chart" data-chart="${data}" contenteditable="false"><table width="100%" cellspacing="0" cellpadding="3" style="margin:8px 0">` +
      r.it.map(x => {
        const p = Math.max(3, Math.round(x[1] / mx * 100));
        return `<tr><td style="width:32%;font-size:11pt">${esc(x[0])}</td><td style="width:56%"><table cellspacing="0" cellpadding="0" width="${p}%"><tr><td bgcolor="#0e8a94" style="background:#0e8a94;height:16px;font-size:2pt">&nbsp;</td></tr></table></td><td style="width:12%;font-size:11pt"><b>${esc(x[2])}</b></td></tr>`;
      }).join('') +
      `</table></div><p class="cap" data-kind="c" data-title="${esc(r.title)}" style="text-indent:0;text-align:center"><i>${LANG.chart[lg](n, esc(r.title))}</i></p>` +
      `<p class="src" style="text-indent:0;text-align:center;font-size:11pt"><i>${LANG.src[lg]}</i></p>`;
  }

  /* Matnni paragraflarga bo'lish */
  const clean = t => String(t).replace(/[#*_`]/g, '').trim().split(/\n+/).map(x => x.trim()).filter(Boolean).map(x => '<p>' + esc(x) + '</p>').join('');

  function refs(t) {
    return String(t).replace(/[#*]/g, '').split('\n').map(x => x.trim().replace(/^\d+[.)]\s*/, '')).filter(Boolean)
      .map((x, i) => `<p style="text-indent:0">${i + 1}. ${esc(x)}</p>`).join('');
  }

  /* Titul varag'i. f — maydonlar qiymati, D — dizayn (0/1), lg — til */
  function cover(f, D, lg) {
    const blank = '______________________';
    const v = x => esc(f[x] || '') || blank;
    const frame = D === 1 ? 'border:4px double #0e8a94;padding:26px;color:#0b2a4a;' : '';
    const topic = esc(f.mavzu || '');
    const topicBlock = lg >= 2
      ? `<p>${LANG.topic[lg]}</p><p><b>«${topic}»</b></p>`
      : `<p><b>«${topic}»</b></p><p>${LANG.topic[lg]}</p>`;
    return `<div class="cover" style="text-align:center;${frame}font-size:14pt">` +
      `<p style="text-align:center"><b>${esc(f.vaz)}</b></p>` +
      `<p style="text-align:center"><b>${esc((f.uni || '').toUpperCase()) || blank}</b></p>` +
      `<p style="text-align:center">${LANG.fac[lg](v('fak'), v('gur'))}</p>` +
      (D === 1 ? '<p style="text-align:center;font-size:30pt;color:#d4a72c">❖ ✦ ❖</p>' : '<p>&nbsp;</p><p>&nbsp;</p>') +
      topicBlock.replace(/<p>/g, '<p style="text-align:center">') +
      `<h1 style="text-align:center;font-size:26pt;letter-spacing:2px;margin:18px 0">${LANG.thesis[lg]}</h1><p>&nbsp;</p><p>&nbsp;</p>` +
      `<p style="text-align:right">${LANG.done[lg]}: <b>${v('baj')}</b></p>` +
      `<p style="text-align:right">${LANG.sup[lg]}: <b>${v('rah')}</b></p><p>&nbsp;</p><p>&nbsp;</p>` +
      `<p style="text-align:center">${esc(f.sh || '')}</p></div>`;
  }

  /* Bitta bo'lim qayta yozilgach, jadval va diagramma raqamlarini tartiblash */
  function renumber(root, lg) {
    let t = 0, c = 0;
    root.querySelectorAll('.cap[data-kind]').forEach(el => {
      const title = esc(el.dataset.title || '');
      el.innerHTML = '<i>' + (el.dataset.kind === 't' ? LANG.table[lg](++t, title) : LANG.chart[lg](++c, title)) + '</i>';
    });
    return { t, c };
  }

  return { renumber, items, placement, parseTable, parseChart, renderTable, renderChart, clean, refs, cover };
})();
