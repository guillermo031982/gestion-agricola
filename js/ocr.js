// OCR en el navegador con Tesseract.js (alojado en vendor/ocr, datos de español incluidos; funciona sin conexión tras la primera vez)
// Preproceso pensado para tickets térmicos fotografiados: recorte del papel, enderezado, fondo claro uniforme, texto ampliado y varios intentos.
const OCR = (() => {
  const BASE = new URL('vendor/ocr/', location.href).href;
  let loading = null;
  function loadLib() {
    if (window.Tesseract) return Promise.resolve();
    if (!loading) loading = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = BASE + 'tesseract.min.js'; s.onload = res; s.onerror = () => { loading = null; rej(new Error('No se pudo cargar el lector de texto.')); };
      document.head.appendChild(s);
    });
    return loading;
  }
  const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  async function loadBmp(blob) {
    if (window.createImageBitmap) { try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch (e) { /* sigue */ } }
    return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(blob); });
  }
  function otsu(hist, total) {
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let wB = 0, sB = 0, best = 0, thr = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue; const wF = total - wB; if (!wF) break;
      sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; thr = t; }
    }
    return thr;
  }
  function grayOf(canvas) {
    const g = canvas.getContext('2d', { willReadFrequently: true }), im = g.getImageData(0, 0, canvas.width, canvas.height), d = im.data, n = canvas.width * canvas.height, out = new Uint8Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) out[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
    return out;
  }
  function putGray(gray, w, h) {
    const c = mkCanvas(w, h), g = c.getContext('2d'), im = g.createImageData(w, h), d = im.data;
    for (let i = 0, j = 0; i < gray.length; i++, j += 4) { d[j] = d[j + 1] = d[j + 2] = gray[i]; d[j + 3] = 255; }
    g.putImageData(im, 0, 0); return c;
  }

  // 1) Localiza el papel del ticket. Además de la mayor mancha clara (foto sobre fondo oscuro),
  //    puntúa candidatos: papel blanco frente a un fondo crema (captura de la app) y papel dentro de un marco negro.
  function findPaper(bmp) {
    const W = bmp.width, H = bmp.height, k = 360 / Math.max(W, H), sw = Math.max(8, Math.round(W * k)), sh = Math.max(8, Math.round(H * k));
    const c = mkCanvas(sw, sh); c.getContext('2d').drawImage(bmp, 0, 0, sw, sh);
    const gr = grayOf(c), hist = new Uint32Array(256); gr.forEach(v => hist[v]++);
    const thr = otsu(hist, gr.length);

    function components(mask, minCnt) {
      const lab = new Int32Array(mask.length), stack = new Int32Array(mask.length), out = [];
      for (let s = 0, id = 0; s < mask.length; s++) {
        if (!mask[s] || lab[s]) continue;
        id++; let sp = 0, cnt = 0, x0 = sw, x1 = 0, y0 = sh, y1 = 0;
        stack[sp++] = s; lab[s] = id;
        while (sp) {
          const p = stack[--sp], x = p % sw, y = (p / sw) | 0; cnt++;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          if (x > 0 && mask[p - 1] && !lab[p - 1]) { lab[p - 1] = id; stack[sp++] = p - 1; }
          if (x < sw - 1 && mask[p + 1] && !lab[p + 1]) { lab[p + 1] = id; stack[sp++] = p + 1; }
          if (y > 0 && mask[p - sw] && !lab[p - sw]) { lab[p - sw] = id; stack[sp++] = p - sw; }
          if (y < sh - 1 && mask[p + sw] && !lab[p + sw]) { lab[p + sw] = id; stack[sp++] = p + sw; }
        }
        if (cnt >= (minCnt || 80)) out.push({ cnt, x0, x1, y0, y1 });
      }
      return out;
    }
    function darkFrac(bb) {
      let dark = 0, bor = 0; const ring = 3, tD = Math.min(thr * 0.7, 80);
      for (let y = Math.max(0, bb.y0 - ring); y <= Math.min(sh - 1, bb.y1 + ring); y++)
        for (let x = Math.max(0, bb.x0 - ring); x <= Math.min(sw - 1, bb.x1 + ring); x++) {
          if (x >= bb.x0 && x <= bb.x1 && y >= bb.y0 && y <= bb.y1) continue;
          bor++; if (gr[y * sw + x] < tD) dark++;
        }
      return bor ? dark / bor : 0;
    }
    function score(bb) {
      const bw = bb.x1 - bb.x0 + 1, bh = bb.y1 - bb.y0 + 1, area = bw * bh;
      const ratio = area / (sw * sh), fill = bb.cnt / area, ar = bw / bh, dark = darkFrac(bb);
      if (ratio < 0.04 || ratio > 0.97 || fill < 0.4 || ar > 3.5) return -1;
      let s = Math.min(1, dark) * 25 + Math.min(1, fill) * 10;
      if (ar >= 0.28 && ar <= 0.85) s += 18; else if (ar >= 0.2 && ar <= 1.1) s += 8; else if (ar > 1.6) s -= 12;
      if (ratio >= 0.08 && ratio <= 0.62) s += 16; else if (ratio > 0.8) s -= 20; else if (ratio > 0.7) s -= 8;
      if (bh >= sh * 0.25 && bw >= sw * 0.12) s += 6;
      return s;
    }
    const cands = [];
    const addMask = mask => { for (const bb of components(mask, 80)) { const sc = score(bb); if (sc >= 0) cands.push({ ...bb, sc }); } };

    const mOtsu = new Uint8Array(gr.length);
    let bright = 0; for (let i = 0; i < gr.length; i++) if (gr[i] > thr) { mOtsu[i] = 1; bright++; }
    const frac = bright / gr.length;
    if (frac >= 0.05 && frac <= 0.95) addMask(mOtsu);

    // Umbral alto: separa el papel blanco del fondo crema de una captura de pantalla de la app
    const hi = Math.max(thr + 30, Math.min(250, ((thr + 255) / 2) | 0));
    if (hi > thr + 15) {
      const mHi = new Uint8Array(gr.length);
      for (let i = 0; i < gr.length; i++) if (gr[i] >= hi) mHi[i] = 1;
      addMask(mHi);
    }

    // Papel dentro de un marco oscuro (vista previa de la cámara, o foto sobre una mesa oscura)
    const mDark = new Uint8Array(gr.length), tDark = Math.min(thr * 0.45, 50);
    for (let i = 0; i < gr.length; i++) if (gr[i] < tDark) mDark[i] = 1;
    for (const d of components(mDark, 200)) {
      const area = (d.x1 - d.x0 + 1) * (d.y1 - d.y0 + 1), dfill = d.cnt / area;
      if (area / (sw * sh) < 0.1 || dfill > 0.88 || dfill < 0.15) continue;
      const mIn = new Uint8Array(gr.length);
      for (let y = d.y0; y <= d.y1; y++) for (let x = d.x0; x <= d.x1; x++) if (gr[y * sw + x] > thr) mIn[y * sw + x] = 1;
      addMask(mIn);
    }

    if (!cands.length) return null;
    cands.sort((a, b) => b.sc - a.sc);
    const bb = cands[0];
    const area = (bb.x1 - bb.x0 + 1) * (bb.y1 - bb.y0 + 1), ratio = area / (sw * sh), fill = bb.cnt / area;
    if (bb.sc < 8 || ratio < 0.06 || ratio > 0.96 || fill < 0.45) return null;
    const mx = (bb.x1 - bb.x0) * 0.015 + 1, my = (bb.y1 - bb.y0) * 0.01 + 1;
    const x0 = Math.max(0, bb.x0 + mx), x1 = Math.min(sw, bb.x1 + 1 - mx), y0 = Math.max(0, bb.y0 + my), y1 = Math.min(sh, bb.y1 + 1 - my);
    return { x: x0 / k, y: y0 / k, w: (x1 - x0) / k, h: (y1 - y0) / k };
  }

  // 2) Ángulo de inclinación por proyección horizontal (el texto recto da filas muy contrastadas)
  function estimateSkew(gray, w, h) {
    const step = Math.max(1, Math.floor(Math.max(w, h) / 500)), pts = [];
    let mean = 0, cnt = 0; for (let i = 0; i < gray.length; i += 7) { mean += gray[i]; cnt++; } mean /= cnt;
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (gray[y * w + x] < mean * 0.72) pts.push(x, y);
    if (pts.length < 400) return 0;
    let bestA = 0, bestS = -1;
    for (let a = -5; a <= 5.001; a += 0.5) {
      const r = a * Math.PI / 180, sn = Math.sin(r), cs = Math.cos(r), bins = new Float32Array(Math.ceil(Math.hypot(w, h) / step) + 4), off = Math.ceil(bins.length / 2);
      for (let i = 0; i < pts.length; i += 2) { const yy = (pts[i + 1] * cs - pts[i] * sn) / step + off; const b = yy | 0; if (b >= 0 && b < bins.length) bins[b]++; }
      let s = 0; for (let i = 1; i < bins.length; i++) { const dv = bins[i] - bins[i - 1]; s += dv * dv; }
      if (s > bestS) { bestS = s; bestA = a; }
    }
    return bestA;
  }

  // 3) Normaliza el fondo con la media local (integral): papel -> blanco uniforme, tinta -> oscura, aunque haya sombras o poca luz
  function normalize(gray, w, h, win) {
    const iw = w + 1, integ = new Float64Array(iw * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += gray[y * w + x]; integ[(y + 1) * iw + x + 1] = integ[y * iw + x + 1] + row; } }
    const r = win >> 1, out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), a = (x1 - x0) * (y1 - y0);
        const m = (integ[y1 * iw + x1] - integ[y0 * iw + x1] - integ[y1 * iw + x0] + integ[y0 * iw + x0]) / a;
        const v = 235 + (gray[y * w + x] - m) * 1.7; out[y * w + x] = v < 0 ? 0 : v > 255 ? 255 : v * 255 / 240 > 255 ? 255 : (v * 255 / 240) | 0;
      }
    }
    return out;
  }

  // Todo el preproceso: devuelve { gray: canvas en grises, bin: canvas binarizado, info }
  async function prepare(blob) {
    const bmp = await loadBmp(blob), W = bmp.width, H = bmp.height;
    const paper = findPaper(bmp), sx = paper ? paper.x : 0, sy = paper ? paper.y : 0, sw = paper ? paper.w : W, sh = paper ? paper.h : H;
    // Escala: texto del ticket ancho ≈ 1500 px (amplía capturas pequeñas hasta 3x, reduce fotos enormes)
    let k = Math.max(0.3, Math.min(3, 1500 / sw)); if (sh * k > 4800) k = 4800 / sh;
    const cw = Math.round(sw * k), ch = Math.round(sh * k);
    let c = mkCanvas(cw, ch), g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(bmp, sx, sy, sw, sh, 0, 0, cw, ch);
    let gray = grayOf(c);
    // Fondo oscuro que sobra por los bordes -> blanco (solo lo oscuro conectado al borde)
    if (paper) {
      const hist = new Uint32Array(256); gray.forEach(v => hist[v]++); const thr = otsu(hist, gray.length) * 0.8;
      const st = new Int32Array(gray.length), seen = new Uint8Array(gray.length); let sp = 0;
      const push = p => { if (!seen[p] && gray[p] < thr) { seen[p] = 1; st[sp++] = p; } };
      for (let x = 0; x < cw; x++) { push(x); push((ch - 1) * cw + x); } for (let y = 0; y < ch; y++) { push(y * cw); push(y * cw + cw - 1); }
      while (sp) { const p = st[--sp], x = p % cw; gray[p] = 255; if (x > 0) push(p - 1); if (x < cw - 1) push(p + 1); if (p >= cw) push(p - cw); if (p < gray.length - cw) push(p + cw); }
    }
    const angle = estimateSkew(gray, cw, ch);
    let w = cw, h = ch;
    if (Math.abs(angle) >= 0.5) {
      const r = -angle * Math.PI / 180, nw = Math.round(Math.abs(cw * Math.cos(r)) + Math.abs(ch * Math.sin(r))), nh = Math.round(Math.abs(cw * Math.sin(r)) + Math.abs(ch * Math.cos(r)));
      const rc = mkCanvas(nw, nh), rg = rc.getContext('2d'); rg.fillStyle = '#fff'; rg.fillRect(0, 0, nw, nh); rg.translate(nw / 2, nh / 2); rg.rotate(r);
      rg.drawImage(putGray(gray, cw, ch), -cw / 2, -ch / 2); gray = grayOf(rc); w = nw; h = nh;
    }
    // Márgenes blancos (Tesseract lee mejor con borde) y normalización
    const pad = 24, pw = w + pad * 2, ph = h + pad * 2, padded = new Uint8Array(pw * ph).fill(255);
    for (let y = 0; y < h; y++) padded.set(gray.subarray(y * w, y * w + w), (y + pad) * pw + pad);
    const win = Math.max(31, Math.round(pw / 14)) | 1;
    const norm = normalize(padded, pw, ph, win);
    const bin = new Uint8Array(norm.length); for (let i = 0; i < norm.length; i++) bin[i] = norm[i] < 170 ? 0 : 255;
    return { gray: putGray(norm, pw, ph), bin: putGray(bin, pw, ph), info: { cropped: !!paper, angle, scale: +k.toFixed(2), size: [pw, ph] } };
  }

  async function scan(blob, onStatus) {
    onStatus && onStatus('Cargando lector de texto…');
    await loadLib();
    const worker = await Tesseract.createWorker('spa', 1, {
      workerPath: BASE + 'worker.min.js', corePath: BASE, langPath: BASE + 'lang', gzip: true,
      logger: m => { if (!onStatus || scan.pass == null) return; if (m.status === 'recognizing text') onStatus(`Leyendo la factura… intento ${scan.pass}/${scan.total} · ${Math.round(m.progress * 100)}%`); else if (/loading|initializ/.test(m.status)) onStatus('Preparando el lector…'); },
    });
    try {
      onStatus && onStatus('Preparando la imagen…');
      const img = await prepare(blob);
      const plan = [['gray', '6'], ['gray', '4'], ['bin', '6'], ['gray', '3']];
      scan.total = plan.length; const runs = [];
      for (let i = 0; i < plan.length; i++) {
        scan.pass = i + 1;
        await worker.setParameters({ tessedit_pageseg_mode: plan[i][1], preserve_interword_spaces: '1', user_defined_dpi: '300' });
        const { data } = await worker.recognize(img[plan[i][0]]);
        const parsed = InvoiceParse.parse(data.text || ''); const sc = InvoiceParse.score(parsed);
        runs.push({ text: data.text || '', confidence: Math.round(data.confidence || 0), parsed, score: sc, mode: plan[i].join('/') });
        // No pares en el primer intento: un TOTAL "seguro" puede llevar una cifra mal leída (127,48 por 127,18).
        // Solo salimos antes si hay comprobación aritmética, o si TOTAL y EFECTIVO coinciden, y ya tenemos fecha y tienda.
        const agreed = (parsed.hits || []).filter(h => h.score >= 30).length >= 2 && new Set((parsed.hits || []).map(h => h.value)).size === 1;
        if (i >= 1 && parsed.total != null && parsed.totalConfident && !parsed.conflict && (parsed.verified || agreed) && parsed.date && parsed.supplier) break;
      }
      runs.sort((a, b) => b.score - a.score || b.confidence - a.confidence);
      const best = runs[0], merged = { ...best.parsed };
      for (const r of runs.slice(1)) {  // rellena lo que falte con otros intentos
        if (merged.total == null && r.parsed.total != null) { merged.total = r.parsed.total; merged.totalConfident = r.parsed.totalConfident; }
        if (!merged.date && r.parsed.date) merged.date = r.parsed.date;
        if (!merged.supplier && r.parsed.supplier) merged.supplier = r.parsed.supplier;
        if (!merged.category && r.parsed.category) merged.category = r.parsed.category;
      }
      // Junta las cabeceras de todos los intentos: así "VEROS"/"VIUERNS" + "ISORA" pueden reconstruir el proveedor
      const headLines = [];
      runs.forEach(r => (r.text || '').split(/\r?\n/).slice(0, 12).forEach(l => headLines.push(l)));
      const s2 = InvoiceParse.findSupplier(headLines.filter(l => l.trim()));
      if (s2) {
        const better = /VIVERO|FERRETER|COOPERATIVA|GASOLINERA|SUPERMERCADO|JARDINER|AGRICOL/i.test(s2);
        const cur = merged.supplier || '';
        if (!cur || (better && !/VIVERO|FERRETER|COOPERATIVA|GASOLINERA|SUPERMERCADO|JARDINER|AGRICOL/i.test(cur)) || (s2.length > cur.length && s2.toUpperCase().includes(cur.toUpperCase())))
          merged.supplier = s2;
      }
      const d2 = InvoiceParse.findDate(runs.map(r => r.text || '').join('\n').split(/\r?\n/).filter(l => l.trim()));
      if (d2) merged.date = d2; // elige la fecha más coherente entre todos los intentos (p. ej. 2024 frente a 2004)
      if (!merged.category) merged.category = InvoiceParse.guessCategory(runs.map(r => r.text || '').join('\n'));
      // Votación entre intentos: si las lecturas del total difieren en una cifra (6/0, 1/7…), gana la que más veces aparece
      if (runs.length > 1 && !best.parsed.verified) {
        const tally = new Map(); const verifiedRun = runs.find(r => r.parsed.verified && r.parsed.total != null);
        runs.forEach(r => (r.parsed.hits || []).forEach(h => tally.set(h.value, (tally.get(h.value) || 0) + (h.score >= 80 ? 1 : 0.8))));
        if (verifiedRun) { merged.total = verifiedRun.parsed.total; merged.totalConfident = true; }
        else if (tally.size) {
          const top = [...tally.entries()].sort((x, y) => y[1] - x[1] || y[0] - x[0]);
          if (merged.total == null || (top[0][0] !== merged.total && top[0][1] > (tally.get(merged.total) || 0))) merged.total = top[0][0];
          merged.totalConfident = top.length === 1 || top[0][1] - (top[1] ? top[1][1] : 0) >= 1.5;
        }
      }
      const cands = []; runs.forEach(r => r.parsed.candidates.forEach(v => { if (!cands.includes(v)) cands.push(v); }));
      merged.candidates = [...new Set([merged.total, ...best.parsed.candidates, ...cands].filter(v => v != null))].slice(0, 6);
      return { text: best.text, confidence: best.confidence, parsed: merged, passes: runs.length, mode: best.mode, info: img.info };
    } finally { scan.pass = null; worker.terminate(); }
  }
  async function debugPrepare(blob) { const r = await prepare(blob); return { gray: r.gray.toDataURL('image/png'), bin: r.bin.toDataURL('image/png'), info: r.info }; }

  async function preload(onStatus) {
    const files = ['tesseract.min.js', 'worker.min.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-lstm.wasm.js', 'lang/spa.traineddata.gz'];
    let i = 0; for (const f of files) { onStatus && onStatus(`Descargando ${++i}/${files.length}…`); const r = await fetch(BASE + f); if (!r.ok) throw new Error('Error al descargar ' + f); await r.arrayBuffer(); }
  }
  return { scan, preload, prepare, debugPrepare };
})();
