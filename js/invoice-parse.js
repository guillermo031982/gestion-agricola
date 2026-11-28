// Interpreta el texto leído por OCR de una factura/ticket español: total, fecha, proveedor y categoría sugerida.
// Pensado para tickets térmicos reales: tolera confusiones del OCR (T0TAL, TOTAI, 127 ,18, 2O26…).
const InvoiceParse = (() => {
  const MONTHS = { enero: 1, ene: 1, febrero: 2, feb: 2, marzo: 3, mar: 3, abril: 4, abr: 4, mayo: 5, may: 5, junio: 6, jun: 6, julio: 7, jul: 7,
    agosto: 8, ago: 8, septiembre: 9, setiembre: 9, sept: 9, sep: 9, octubre: 10, oct: 10, noviembre: 11, nov: 11, diciembre: 12, dic: 12 };
  const strip = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const up = s => strip(s).toUpperCase();
  const AMOUNT_RE = /(?<![\d.,\/-])(\d{1,3}(?:[. ]\d{3})+|\d+)\s?[,.]\s?(\d{2})(?![\d])(?![.\/-]\d)/g;
  const NUMCH = { O: '0', o: '0', I: '1', l: '1', '|': '1' };

  // "127 ,18" -> "127,18"; "1O7,l8" -> "107,18" (solo dentro de cifras con separador decimal)
  function fixNums(line) {
    let s = line.replace(/(\d)\s+([,.])\s*(\d{2})(?!\d)/g, '$1$2$3').replace(/(\d)([,.])\s+(\d{2})(?!\d)/g, '$1$2$3');
    return s.replace(/(?<![A-Za-z])[\dOoIl|]+[,.][\dOoIl|]{2}(?![\dA-Za-z])/g, t => /\d/.test(t) ? t.replace(/[OoIl|]/g, c => NUMCH[c]) : t);
  }
  function amountsIn(line) {
    const out = []; let m; const s = fixNums(line); AMOUNT_RE.lastIndex = 0;
    while ((m = AMOUNT_RE.exec(s))) {
      const v = Number(m[1].replace(/[. ]/g, '') + '.' + m[2]);
      if (isFinite(v) && v > 0 && v < 1e6) out.push({ value: Math.round(v * 100) / 100, index: m.index });
    }
    return out;
  }

  const TOTAL_WORD = /(?<![A-Z])T\s?[O0]\s?T\s?[A4]\s?[LI1|](?![A-Z])/g;
  const STRONG = /TOTAL\s*(A\s*)?PAGAR|TOTAL\s*FACTURA|TOTAL\s*FRA|IMPORTE\s*TOTAL|TOTAL\s*DOCUMENTO|TOTAL\s*TICKET|TOTAL\s*COMPRA|TOTAL\s*\(?\s*EUR|TOTAL\s*IMPORTE|A\s*PAGAR|LIQUIDO/g;
  const PAYMENT = /EFECTIVO|TARJETA|VISA|MASTERCARD|CONTACTLESS|PAGADO|COBRADO|CONTADO/g;
  const BAD_TOTAL = /SUB\s*-?\s*TOTAL|BASE|IVA|IGIC|I\.?G\.?I\.?C|CUOTA|DTO|DESCUENTO|ENTREGA|CAMBIO|ARTICULO|UNIDADES|TOTAL\s*LINEA|PUNTOS|AHORRO/;
  const SKIP_PAY = /CAMBIO|ENTREGADO|RECIBIDO|DEVUELTO|VUELTA/;

  function matches(re, s) { const out = []; re.lastIndex = 0; let m; while ((m = re.exec(s))) { out.push(m.index); if (m[0] === '') re.lastIndex++; } return out; }

  function findTotal(lines) {
    const n = lines.length, hits = [];
    const amountFor = (i, pos) => {
      const fx = fixNums(lines[i]); let am = amountsIn(lines[i]);
      const after = am.find(a => a.index >= pos);
      if (after) return after.value;
      if (am.length) return am[am.length - 1].value;
      if (lines[i + 1]) { am = amountsIn(lines[i + 1]); if (am.length) return am[0].value; }
      return null;
    };
    lines.forEach((raw, i) => {
      const U = up(fixNums(raw));
      const sub = /SUB\s*-?\s*TOTAL/.test(U);
      for (const pos of matches(STRONG, U)) if (!sub || /A\s*PAGAR|IMPORTE\s*TOTAL/.test(U)) { const v = amountFor(i, pos); if (v != null) hits.push({ value: v, score: 100, line: raw.trim(), i }); }
      if (!BAD_TOTAL.test(U) || /TOTAL\s*[:=]?\s*\d/.test(U) && !sub && !/BASE|IVA|IGIC|CUOTA/.test(U)) {
        for (const pos of matches(TOTAL_WORD, U)) { const v = amountFor(i, pos); if (v != null && !sub) hits.push({ value: v, score: 80, line: raw.trim(), i }); }
      }
      if (/IMPORTE/.test(U) && !BAD_TOTAL.test(U) && !/ENTREGADO|RECIBIDO/.test(U)) { const v = amountFor(i, U.indexOf('IMPORTE')); if (v != null) hits.push({ value: v, score: 40, line: raw.trim(), i }); }
      if (!SKIP_PAY.test(U)) for (const pos of matches(PAYMENT, U)) { const v = amountFor(i, pos); if (v != null) hits.push({ value: v, score: 30, line: raw.trim(), i }); }
    });
    // Acuerdo entre líneas: dos pistas con la misma cifra = muy fiable
    const byVal = new Map();
    hits.forEach(h => { const e = byVal.get(h.value) || { value: h.value, max: 0, lines: new Set(), line: '', i: h.i }; e.max = Math.max(e.max, h.score); e.lines.add(h.i + ':' + h.line.slice(0, 20)); if (h.score >= e.max) e.line = h.line; byVal.set(h.value, e); });
    const cand = [...byVal.values()].map(e => ({ value: e.value, score: e.max + (e.lines.size > 1 ? 50 : 0), line: e.line, agree: e.lines.size > 1, max: e.max }));
    // Comprobaciones aritméticas: base + impuestos = total; suma de líneas = total
    const lastAmt = l => { const am = amountsIn(l); return am.length ? am[am.length - 1].value : null; };
    const bases = [], taxes = []; let itemsSum = 0, itemsN = 0;
    lines.forEach(l => {
      const U = up(fixNums(l)), v = lastAmt(l); if (v == null) return;
      if (/BASE/.test(U) && !/TOTAL/.test(U)) bases.push(v);
      else if (/(?<![A-Z])(IGIC|IVA|I\.?G\.?I\.?C)(?![A-Z])/.test(U)) taxes.push(v);
      else if (!/TOTAL|EFECTIVO|TARJETA|VISA|CAMBIO|ENTREGA|IMPORTE|PAGAR|PAGADO|COBRADO|CONTADO|DTO|DESCUENTO|TRANSPORTE|ENVIO|PORTES|[A-Z]{3,}\s*:?\s*$/.test(U) && /[A-Z]{3}/.test(U)) { itemsSum += v; itemsN++; }
    });
    const near = (x, y) => Math.abs(x - y) < 0.011;
    let verified = false;
    if (bases.length && taxes.length) {
      const bs = bases.reduce((x, y) => x + y, 0), ts = taxes.reduce((x, y) => x + y, 0);
      const rates = [0.03, 0.04, 0.05, 0.07, 0.095, 0.10, 0.15, 0.20, 0.21, 0.0];
      const rateOk = bases.length === taxes.length ? bases.every((b, k) => b > 0 && rates.some(r => Math.abs(taxes[k] / b - r) < 0.003 + 0.0006 * 0)) : true;
      const derived = Math.round((bs + ts) * 100) / 100;
      const e = cand.find(c => near(c.value, derived));
      if (e) { e.score += 60; e.agree = true; e.verified = true; verified = true; }
      else if (rateOk && derived > 0) { cand.push({ value: derived, score: 120, line: 'base + impuestos', agree: true, max: 120, verified: true }); verified = true; }
    }
    if (itemsN >= 2) cand.forEach(c => { if (near(c.value, itemsSum)) { c.score += 40; c.agree = true; c.itemsOk = true; } });
    // Resto de importes: el mayor de la zona inferior suele ser el total
    const all = [];
    lines.forEach((raw, i) => { const euro = /€|EUR/i.test(raw); amountsIn(raw).forEach(a => all.push({ value: a.value, euro, i })); });
    const gmax = all.reduce((m, a) => Math.max(m, a.value), 0);
    const bottom = all.filter(a => a.i >= n * 0.55), bmax = bottom.reduce((m, a) => Math.max(m, a.value), 0);
    all.forEach(a => { const s = 1 + (a.euro ? 3 : 0) + 3 * (a.i / Math.max(1, n)) + (a.value === bmax && bmax ? 4 : 0) + (a.value === gmax ? 2 : 0); cand.push({ value: a.value, score: s, line: '', agree: false, max: 0 }); });
    cand.sort((a, b) => b.score - a.score || b.value - a.value);
    const seen = new Set(), list = [];
    for (const c of cand) if (!seen.has(c.value)) { seen.add(c.value); list.push(c); if (list.length >= 6) break; }
    const best = list[0] || null;
    const sim = (x, y) => { const p = x.toFixed(2), q = y.toFixed(2); if (p.length !== q.length) return false; let d = 0; for (let k = 0; k < p.length; k++) if (p[k] !== q[k]) d++; return d <= 1; };
    const keyVals = [...new Set(hits.filter(h => h.score >= 30).map(h => h.value))];
    const conflict = !!best && !best.verified && keyVals.some(v => v !== best.value && sim(v, best.value));
    return { best, candidates: list, confident: !!best && (best.max >= 80 || best.agree) && !conflict, conflict, verified: !!(best && best.verified),
      hits: hits.filter(h => h.score >= 30).map(h => ({ value: h.value, score: h.score })) };
  }

  function normDateLine(l) {
    return l.replace(/(?<=[\d\/.\-])[Oo](?=[\d\/.\-])|(?<=\d)[Oo]|[Oo](?=\d)/g, '0').replace(/(?<=\d)[Il|](?=\d|[\/.\-])|(?<=[\/.\-])[Il|](?=\d)/g, '1');
  }
  function findDate(lines, now = new Date()) {
    const cands = []; const maxT = now.getTime() + 3 * 864e5;
    const mk = (d, m, y, score, i) => {
      if (y < 100) y += 2000;
      if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return;
      const dt = new Date(y, m - 1, d, 12); if (dt.getMonth() !== m - 1 || dt.getTime() > maxT) return;
      const L = up(lines[i]); if (/VENCIMIENTO|VTO/.test(L)) score -= 10; if (/FECHA|DATE/.test(L)) score += 10;
      cands.push({ iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, score: score - i * 0.01 });
    };
    lines.forEach((raw, i) => {
      const l = normDateLine(raw); let m;
      const r1 = /(?<!\d)(\d{1,2})\s*[\/\-.,]\s*(\d{1,2})\s*[\/\-.,]\s*(\d{4}|\d{2})(?!\d)/g;
      while ((m = r1.exec(l))) mk(+m[1], +m[2], +m[3], m[3].length === 4 ? 5 : 3, i);
      const r1b = /(?<!\d)(\d{1,2})\s+(\d{1,2})\s+(20\d{2})(?!\d)/g;
      while ((m = r1b.exec(l))) mk(+m[1], +m[2], +m[3], 2, i);
      const r2 = /(?<!\d)(\d{4})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?!\d)/g;
      while ((m = r2.exec(l))) mk(+m[3], +m[2], +m[1], 5, i);
      const r3 = /(?<!\d)(\d{1,2})\s*(?:de\s+)?([A-Za-zñÑáéíóú]{3,10})\.?\s*(?:de\s+|del\s+)?(\d{4})/gi;
      while ((m = r3.exec(l))) { const mo = MONTHS[strip(m[2]).toLowerCase()]; if (mo) mk(+m[1], mo, +m[3], 6, i); }
    });
    cands.sort((a, b) => b.score - a.score);
    return cands[0] ? cands[0].iso : null;
  }

  const ADDR = /\b(CTRA|CARRETERA|C\/|CALLE|CL\b|AVDA|AVENIDA|PLAZA|PZA|URB|URBANIZACION|POLIGONO|POL\b|LOCAL|KM|N\.?I\.?F|C\.?I\.?F|TEL|TLF|TELF|TELEFONO|FAX|WWW|HTTP|EMAIL|E-MAIL|C\.?P\b|FACTURA|TICKET|ALBARAN|SIMPLIFICADA|DUPLICADO|COPIA|ORIGINAL|CLIENTE|FECHA|HORA|CAJA|OPERADOR|ATENDIDO|DOCUMENTO|GRACIAS|DESCRIPCION|CANT|PRECIO|IMPORTE|TOTAL)\b|@|\b\d{5}\b/;
  const SUP_KW = /VIVERO|PLANTAS|AGRO|AGRICOL|JARDIN|GARDEN|SEMILLA|FERRETER|BRICO|COOPERATIVA|ALMACEN|SUMINISTRO|MATERIAL|FLORES|FLORIST|CENTRO|FARMACIA|SUPERMERCADO|GASOLINERA|HNOS|HERMANOS/;
  function findSupplier(lines) {
    let best = null;
    const segs = [];
    lines.slice(0, 14).forEach((raw, i) => raw.replace(/[|_*#~=\[\]{}<>«»]+/g, ' ').split(/\s{3,}/).forEach(seg => segs.push([seg, i])));
    segs.forEach(([seg, i]) => {
      let t = seg.replace(/\s+/g, ' ').trim().replace(/\s+(FACTURA|TICKET|ALBAR[AÁ]N)\b.*$/i, '');
      // quita basura inicial del OCR ("Lo, CTRA…" -> "CTRA…", "I VIVEROS X" -> "VIVEROS X")
      for (let k = 0; k < 2; k++) t = t.replace(/^[^A-Za-zÁÉÍÓÚÑ0-9]*[A-Za-z]{1,2}[,.;:]?\s+(?=\S)/, m => /^(S\.?L|S\.?A|C\.?B)\b/i.test(m) ? m : '');
      t = t.replace(/^[^A-Za-zÁÉÍÓÚÑ0-9]+/, '');
      if (t.length < 4) return;
      const U = up(t);
      if (ADDR.test(U)) return;
      if (/\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}/.test(t)) return;
      const toks = t.split(' '), good = toks.filter(w => /^[A-Za-zÁÉÍÓÚÑÜáéíóúñü.&,'-]{3,}$/.test(w)).length;
      const letters = (U.match(/[A-Z]/g) || []).length, digits = (U.match(/\d/g) || []).length;
      if (letters < 5 || digits > letters * 0.3 || good / toks.length < 0.6) return;
      let score = 12 - i * 1.2 + good * 0.8;
      if (t === t.toUpperCase()) score += 2;
      if (/\b(S\.?L\.?U?|S\.?A\.?|S\.?C\.?|C\.?B\.?|SCOOP|COOP|HNOS|HERMANOS|CIA)\b\.?/.test(U)) score += 4;
      if (SUP_KW.test(U)) score += 6;
      if (!best || score > best.score) best = { text: t.replace(/[^A-Za-z0-9.ÁÉÍÓÚÑáéíóúñ)]+$/g, ''), score };
    });
    return best ? best.text.replace(/\s+(FACTURA|TICKET|ALBAR[AÁ]N|FRA\.?)(\s.*)?$/i, '').slice(0, 60) : '';
  }

  const PLANT_WORDS = /VIVERO|PLANTON|PLANTAS?\b|SEMILLA|ARBOL|FRUTAL|INJERTO|ESQUEJE|BULBO|AGUACATE|MANGO|CITRIC|PARCHITA|MARACUYA|PAPAYA|GIRASOL|PLATANERA|PLATANO|GUAYABO|LIMONERO|NARANJO|MANDARINO|HIGUERA|OLIVO|PITAYA|CHIRIMOYO|NISPERO|GRANADO|VID\b|PARRA|ALOE|ROSAL|GERANIO|BUGANVILLA|HIBISCO|LAVANDA|ROMERO|ALBAHACA|TOMATERA|FRESA|CAFETO|MACETA|MACETERO|DRAGO|PALMERA|CACTUS|SUCULENTA|JAZMIN|BEGONIA/g;
  function guessCategory(text) {
    const U = up(text);
    if (/VIVERO/.test(U) || (U.match(PLANT_WORDS) || []).length >= 2) return 'plantas';
    if (PLANT_WORDS.test(U)) { PLANT_WORDS.lastIndex = 0; if (!/FERRETER|HERRAMIENT|BRICO/.test(U)) return 'plantas'; }
    PLANT_WORDS.lastIndex = 0;
    if (/FERRETER|HERRAMIENT|BRICO|TUBER|MANGUERA|TIJERA|AZADA|ABONO|SUSTRATO|MALLA|ALAMBRE|TORNILL|PINTURA|RIEGO|GOTERO|MATERIAL|LEROY|CARBURANTE|GASOIL|GASOLINA|FERTILIZ|FITOSANIT/.test(U)) return 'material';
    return null;
  }

  function parse(text, now) {
    const lines = String(text || '').split(/\r?\n/).map(l => l.replace(/\s+$/, '')).filter(l => l.trim());
    const t = findTotal(lines);
    const supplier = findSupplier(lines);
    return { total: t.best ? t.best.value : null, totalConfident: t.confident, conflict: t.conflict, verified: t.verified, hits: t.hits, totalLine: t.best ? t.best.line : '', candidates: t.candidates.map(c => c.value),
      date: findDate(lines, now), supplier, category: guessCategory(text) };
  }
  // Puntuación para elegir la mejor lectura entre varios intentos de OCR
  function score(p) { return (p.total != null ? (p.totalConfident ? 45 : 12) : 0) + (p.date ? 20 : 0) + (p.supplier ? 15 : 0); }
  function parseAmount(s) {
    s = String(s == null ? '' : s).replace(/[€\sA-Za-z]/g, ''); if (!s) return null;
    if (/,/.test(s) && /\./.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (/,/.test(s)) s = s.replace(',', '.');
    else if (/\.\d{3}$/.test(s) && !/\.\d{3}\./.test(s) && s.split('.').length === 2 && s.length > 4) s = s.replace('.', '');
    const v = Number(s); return isFinite(v) ? Math.round(v * 100) / 100 : null;
  }
  return { parse, score, parseAmount, amountsIn, findTotal, findDate, findSupplier, guessCategory };
})();
if (typeof module !== 'undefined') module.exports = InvoiceParse;
