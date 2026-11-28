// Interpreta el texto leído por OCR de una factura/ticket español: total, fecha, proveedor y categoría sugerida.
const InvoiceParse = (() => {
  const MONTHS = { enero: 1, ene: 1, febrero: 2, feb: 2, marzo: 3, mar: 3, abril: 4, abr: 4, mayo: 5, may: 5, junio: 6, jun: 6, julio: 7, jul: 7,
    agosto: 8, ago: 8, septiembre: 9, setiembre: 9, sept: 9, sep: 9, octubre: 10, oct: 10, noviembre: 11, nov: 11, diciembre: 12, dic: 12 };
  const strip = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const up = s => strip(s).toUpperCase();
  const AMOUNT_RE = /(?<![\d.,\/-])(\d{1,3}(?:[. ]\d{3})+|\d+)\s?[,.]\s?(\d{2})(?![\d])(?![.\/-]\d)/g;

  function amountsIn(line) {
    const out = []; let m; AMOUNT_RE.lastIndex = 0;
    while ((m = AMOUNT_RE.exec(line))) {
      const v = Number(m[1].replace(/[. ]/g, '') + '.' + m[2]);
      if (isFinite(v) && v > 0 && v < 1e6) out.push({ value: Math.round(v * 100) / 100, index: m.index });
    }
    return out;
  }

  function findTotal(lines) {
    const cand = [];
    const add = (value, score, line) => cand.push({ value, score, line });
    lines.forEach((raw, i) => {
      const L = up(raw);
      let score = 0;
      const bad = /SUB\s*-?\s*TOTAL|BASE|IVA|IGIC|I\.?G\.?I\.?C|CUOTA|DTO|DESCUENTO|ENTREGA|CAMBIO|ARTICULO|UNIDADES|TOTAL\s*LINEA|PUNTOS|AHORRO/.test(L);
      if (/TOTAL\s*(A\s*)?PAGAR|TOTAL\s*FACTURA|TOTAL\s*FRA|IMPORTE\s*TOTAL|TOTAL\s*DOCUMENTO|TOTAL\s*TICKET|TOTAL\s*COMPRA|TOTAL\s*\(?\s*EUR|TOTAL\s*[:=]?\s*[\d]+[.,]\d\d\s*(€|EUR)|A\s*PAGAR|TOTAL\s*IMPORTE|LIQUIDO/.test(L) && !/SUB\s*-?\s*TOTAL|ENTREGA|CAMBIO/.test(L)) score = 100;
      else if (/\bT\s?O\s?T\s?A\s?L\b/.test(L) && !bad) score = 80;
      else if (/IMPORTE/.test(L) && !bad && !/ENTREGADO|RECIBIDO/.test(L)) score = 40;
      else if (/TARJETA|VISA|MASTERCARD|CONTACTLESS|PAGADO/.test(L) && !/CAMBIO|ENTREGA/.test(L)) score = 25;
      if (score) {
        let am = amountsIn(raw);
        if (!am.length && lines[i + 1]) am = amountsIn(lines[i + 1]); // la cifra puede caer en la línea siguiente
        if (am.length) add(am[am.length - 1].value, score, raw.trim());
      }
    });
    // Resto de importes del documento, con menor prioridad (el mayor suele ser el total)
    const all = [];
    lines.forEach(raw => { const euro = /€|EUR/i.test(raw); amountsIn(raw).forEach(a => all.push({ value: a.value, euro })); });
    const max = all.reduce((m, a) => Math.max(m, a.value), 0);
    all.forEach(a => add(a.value, 1 + (a.euro ? 3 : 0) + (a.value === max ? 4 : 0), ''));
    cand.sort((a, b) => b.score - a.score || b.value - a.value);
    const seen = new Set(), list = [];
    for (const c of cand) if (!seen.has(c.value)) { seen.add(c.value); list.push(c); if (list.length >= 6) break; }
    return { best: list[0] || null, candidates: list, confident: !!list[0] && list[0].score >= 25 };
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
    lines.forEach((l, i) => {
      let m;
      const r1 = /(?<!\d)(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4}|\d{2})(?!\d)/g;
      while ((m = r1.exec(l))) mk(+m[1], +m[2], +m[3], m[3].length === 4 ? 5 : 3, i);
      const r2 = /(?<!\d)(\d{4})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?!\d)/g;
      while ((m = r2.exec(l))) mk(+m[3], +m[2], +m[1], 5, i);
      const r3 = /(?<!\d)(\d{1,2})\s*(?:de\s+)?([A-Za-zñÑáéíóú]{3,10})\.?\s*(?:de\s+|del\s+)?(\d{4})/gi;
      while ((m = r3.exec(l))) { const mo = MONTHS[strip(m[2]).toLowerCase()]; if (mo) mk(+m[1], mo, +m[3], 6, i); }
    });
    cands.sort((a, b) => b.score - a.score);
    return cands[0] ? cands[0].iso : null;
  }

  function findSupplier(lines) {
    const skip = /^(FACTURA|TICKET|FRA\b|ALBARAN|COPIA|DUPLICADO|CLIENTE|N\.?I\.?F|C\.?I\.?F|TEL|TLF|FAX|C\/|CALLE|AVDA|AVENIDA|CARRETERA|CTRA|PLAZA|POL\b|POLIGONO|WWW|HTTP|FECHA|HORA|GRACIAS|DOCUMENTO|SIMPLIFICADA|ORIGINAL|CAJA|OPERADOR|ATENDIDO|EMAIL|E-MAIL|CP\b|C\.P)/;
    let best = null;
    lines.slice(0, 12).forEach((raw, i) => {
      const t = raw.replace(/[|_*#~=]+/g, ' ').replace(/\s+/g, ' ').trim(); if (t.length < 3) return;
      const U = up(t); if (skip.test(U)) return;
      const letters = (U.match(/[A-Z]/g) || []).length, digits = (U.match(/\d/g) || []).length;
      if (letters < 3 || digits > letters * 0.4) return;
      if (/\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}/.test(t) || /@/.test(t) || /^\s*(NIF|CIF)/.test(U)) return;
      let score = 10 - i;
      if (t === t.toUpperCase()) score += 2;
      if (/\b(S\.?L\.?U?|S\.?A\.?|S\.?C\.?|C\.?B\.?|SCOOP|COOP|HNOS|HERMANOS|CIA)\b\.?/.test(U)) score += 4;
      if (/FERRETER|VIVERO|AGRO|JARDIN|BRICO|COOPERATIVA|ALMACEN|SUMINISTRO|MATERIAL|GARDEN|FLORES|SEMILLA|FARMACIA|SUPERMERCADO|GASOLINERA/.test(U)) score += 3;
      if (!best || score > best.score) best = { text: t.replace(/^[^A-Za-z0-9ÁÉÍÓÚÑ]+|[^A-Za-z0-9.ÁÉÍÓÚÑ)]+$/gi, ''), score };
    });
    return best ? best.text.replace(/\s+(FACTURA|TICKET|ALBAR[AÁ]N|FRA\.?)(\s.*)?$/i, '').slice(0, 60) : '';
  }

  function guessCategory(text) {
    const U = up(text);
    if (/VIVERO|PLANTON|PLANTA\b|PLANTAS|SEMILLA|ARBOL|FRUTAL|INJERTO|ESQUEJE|BULBO|AGUACATE|MANGO|CITRIC/.test(U)) return 'plantas';
    if (/FERRETER|HERRAMIENT|BRICO|TUBER|MANGUERA|TIJERA|AZADA|ABONO|SUSTRATO|MALLA|ALAMBRE|TORNILL|PINTURA|RIEGO|GOTERO|MATERIAL|LEROY|CARBURANTE|GASOIL|GASOLINA|FERTILIZ|FITOSANIT/.test(U)) return 'material';
    return null;
  }

  function parse(text, now) {
    const lines = String(text || '').split(/\r?\n/).map(l => l.replace(/\s+$/, '')).filter(l => l.trim());
    const t = findTotal(lines);
    return { total: t.best ? t.best.value : null, totalConfident: t.confident, totalLine: t.best ? t.best.line : '', candidates: t.candidates.map(c => c.value),
      date: findDate(lines, now), supplier: findSupplier(lines), category: guessCategory(text) };
  }
  function parseAmount(s) { // "1.234,56" | "12,5" | "12.50" -> número
    s = String(s == null ? '' : s).replace(/[€\sA-Za-z]/g, ''); if (!s) return null;
    if (/,/.test(s) && /\./.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (/,/.test(s)) s = s.replace(',', '.');
    else if (/\.\d{3}$/.test(s) && !/\.\d{3}\./.test(s) && s.split('.').length === 2 && s.length > 4) s = s.replace('.', '');
    const v = Number(s); return isFinite(v) ? Math.round(v * 100) / 100 : null;
  }
  return { parse, parseAmount, amountsIn, findTotal, findDate, findSupplier };
})();
if (typeof module !== 'undefined') module.exports = InvoiceParse;
