/* Yuklab olish: haqiqiy Word (.docx), eski Word (.doc) va chop etish */
'use strict';

const Export = (() => {
  const CDN = [
    'https://cdn.jsdelivr.net/npm/docx@9.16.2/dist/index.iife.js',
    'https://unpkg.com/docx@9.16.2/dist/index.iife.js'
  ];

  /* docx kutubxonasi katta (~1 MB), shuning uchun faqat kerak bo'lganda yuklanadi */
  function loadLib() {
    if (window.docx) return Promise.resolve(window.docx);
    return CDN.reduce((p, src) => p.catch(() => new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => window.docx ? ok(window.docx) : no(new Error('docx'));
      s.onerror = () => { s.remove(); no(new Error('docx')); };
      document.head.appendChild(s);
    })), Promise.reject(new Error('start')));
  }

  function save(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  /* Eski usul: HTML ni Word ochadigan .doc sifatida saqlash (internetsiz ham ishlaydi) */
  function asDoc(root, { fs, lh }) {
    const h = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>' +
      '@page{size:A4;margin:2cm 1.5cm 2cm 3cm}body{font-family:"Times New Roman";font-size:' + fs + 'pt;line-height:' + Math.round(lh * 100) + '%}' +
      'p{text-align:justify;text-indent:1.25cm;margin:0}.pb{page-break-before:always}h2{text-align:center;font-size:' + fs + 'pt}h3{font-size:' + fs + 'pt}</style></head><body>' +
      root.innerHTML + '</body></html>';
    save(new Blob(['﻿', h], { type: 'application/msword' }), 'diplom_ishi.doc');
  }

  /* Diagrammani PNG rasmga aylantirish */
  function chartPng(data) {
    const it = data.it || [], W = 1200, rowH = 64, top = 30, H = top + it.length * rowH + 20;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    const mx = Math.max(...it.map(x => x[1]), 1), labelW = 380, barMax = W - labelW - 170;
    g.textBaseline = 'middle';
    it.forEach((x, i) => {
      const y = top + i * rowH, w = Math.max(6, x[1] / mx * barMax);
      g.fillStyle = '#000'; g.font = '26px "Times New Roman", serif'; g.textAlign = 'right';
      let lab = String(x[0]);
      while (g.measureText(lab).width > labelW - 20 && lab.length > 4) lab = lab.slice(0, -2);
      if (lab !== String(x[0])) lab += '…';
      g.fillText(lab, labelW - 16, y + rowH / 2);
      g.fillStyle = i % 2 ? '#0b2a4a' : '#0e8a94';
      g.fillRect(labelW, y + 12, w, rowH - 24);
      g.fillStyle = '#000'; g.font = 'bold 26px "Times New Roman", serif'; g.textAlign = 'left';
      g.fillText(String(x[2]), labelW + w + 12, y + rowH / 2);
    });
    g.strokeStyle = '#999'; g.lineWidth = 2; g.beginPath(); g.moveTo(labelW, top - 6); g.lineTo(labelW, H - 14); g.stroke();
    const b64 = cv.toDataURL('image/png').split(',')[1], bin = atob(b64), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return { bytes: u, w: 600, h: Math.round(600 * H / W) };
  }

  async function asDocx(root, { fs, lh }) {
    const X = await loadLib();
    const size = fs * 2, line = Math.round(lh * 240), auto = X.LineRuleType.AUTO;
    const AL = { center: X.AlignmentType.CENTER, right: X.AlignmentType.RIGHT, left: X.AlignmentType.LEFT, justify: X.AlignmentType.JUSTIFIED };
    const BLOCK = /^(P|H1|H2|H3|H4|DIV|SECTION|TABLE|UL|OL|LI)$/;

    function alignOf(el, def) {
      for (let n = el; n && n !== root; n = n.parentElement) {
        const a = n.style && n.style.textAlign;
        if (a && AL[a]) return AL[a];
      }
      return def;
    }

    function runs(node, f = {}) {
      const out = [];
      node.childNodes.forEach(n => {
        if (n.nodeType === 3) {
          const t = n.nodeValue.replace(/\s+/g, ' ');
          if (t) out.push(new X.TextRun({ text: t, bold: f.b, italics: f.i, size: f.size }));
        } else if (n.nodeType === 1) {
          if (n.tagName === 'BR') { out.push(new X.TextRun({ break: 1 })); return; }
          const g = { ...f };
          if (/^(B|STRONG|TH)$/.test(n.tagName)) g.b = true;
          if (/^(I|EM)$/.test(n.tagName)) g.i = true;
          const fz = n.style && n.style.fontSize;
          if (fz && /pt$/.test(fz)) g.size = Math.round(parseFloat(fz) * 2);
          out.push(...runs(n, g));
        }
      });
      return out;
    }

    function para(el, ctx) {
      if (el.nodeType === 3) {
        return new X.Paragraph({ children: [new X.TextRun(el.nodeValue.trim())], alignment: AL.justify, indent: { firstLine: 709 }, spacing: { line, lineRule: auto } });
      }
      const tag = el.tagName, head = /^H[1-4]$/.test(tag), st = el.style || {};
      const body = (tag === 'P' || tag === 'DIV') && !ctx.cover && st.textIndent !== '0px' && st.textIndent !== '0';
      const f = { b: head || undefined };
      const fz = st.fontSize;
      if (fz && /pt$/.test(fz)) f.size = Math.round(parseFloat(fz) * 2);
      if (ctx.cover && !f.size) f.size = 28;
      return new X.Paragraph({
        children: runs(el, f),
        alignment: alignOf(el, tag === 'H2' || tag === 'H1' || ctx.cover ? AL.center : (head ? AL.left : AL.justify)),
        indent: body ? { firstLine: 709 } : undefined,
        spacing: head ? { line, lineRule: auto, before: 240, after: 160 } : { line, lineRule: auto },
        pageBreakBefore: !!(el.classList && el.classList.contains('pb')),
        keepNext: head || undefined
      });
    }

    function table(el) {
      const rows = Array.from(el.rows).map((tr, i) => new X.TableRow({
        tableHeader: i === 0,
        children: Array.from(tr.cells).map(td => new X.TableCell({
          shading: td.tagName === 'TH' ? { fill: 'E8F1F2', type: X.ShadingType.CLEAR, color: 'auto' } : undefined,
          margins: { top: 40, bottom: 40, left: 80, right: 80 },
          children: [new X.Paragraph({ children: runs(td, { size: 24, b: td.tagName === 'TH' || undefined }), spacing: { line: 240, lineRule: auto } })]
        }))
      }));
      return new X.Table({ width: { size: 100, type: X.WidthType.PERCENTAGE }, rows });
    }

    function chart(el) {
      let data; try { data = JSON.parse(el.dataset.chart); } catch (e) { return null; }
      const im = chartPng(data);
      return new X.Paragraph({
        alignment: AL.center,
        spacing: { line: 240, lineRule: auto, before: 120 },
        children: [new X.ImageRun({ type: 'png', data: im.bytes, transformation: { width: im.w, height: im.h } })]
      });
    }

    function walk(el, ctx, out) {
      el.childNodes.forEach(n => {
        if (n.nodeType === 3) { if (n.nodeValue.trim()) out.push(para(n, ctx)); return; }
        if (n.nodeType !== 1) return;
        const t = n.tagName;
        if (t === 'TABLE') { out.push(table(n)); return; }
        if (n.classList.contains('chart')) { const c = chart(n); if (c) out.push(c); return; }
        if ((t === 'DIV' || t === 'SECTION' || t === 'UL' || t === 'OL') &&
            Array.from(n.children).some(c => BLOCK.test(c.tagName))) {
          walk(n, { ...ctx, cover: ctx.cover || n.classList.contains('cover') }, out);
          return;
        }
        out.push(para(n, ctx));
      });
    }

    const children = [];
    walk(root, {}, children);

    const pageNum = new X.Footer({ children: [new X.Paragraph({ alignment: AL.center, children: [new X.TextRun({ children: [X.PageNumber.CURRENT] })] })] });
    const d = new X.Document({
      creator: 'Bitiruv',
      title: 'Diplom ishi',
      styles: { default: { document: { run: { font: 'Times New Roman', size }, paragraph: { spacing: { line, lineRule: auto } } } } },
      sections: [{
        properties: {
          titlePage: true,
          page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1701, right: 851 } }
        },
        footers: { default: pageNum, first: new X.Footer({ children: [new X.Paragraph('')] }) },
        children
      }]
    });
    save(await X.Packer.toBlob(d), 'diplom_ishi.docx');
  }

  return { asDocx, asDoc, chartPng };
})();
