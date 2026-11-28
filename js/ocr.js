// OCR en el navegador con Tesseract.js (alojado en vendor/ocr, datos de español incluidos; funciona sin conexión tras la primera vez)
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
  // Escala de grises con estirado de contraste (ayuda con tickets térmicos y fotos con sombra)
  async function prepare(blob) {
    const bmp = await (window.createImageBitmap ? createImageBitmap(blob) : new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(blob); }));
    const w0 = bmp.width, h0 = bmp.height, k = Math.min(1.5, 2600 / Math.max(w0, h0));
    const c = document.createElement('canvas'); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, c.width, c.height);
    const im = g.getImageData(0, 0, c.width, c.height), d = im.data, hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) { const y = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0; d[i] = y; hist[y]++; }
    const total = d.length / 4; let acc = 0, lo = 0, hi = 255;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc > total * 0.01) { lo = i; break; } }
    acc = 0; for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc > total * 0.01) { hi = i; break; } }
    const span = Math.max(1, hi - lo);
    for (let i = 0; i < d.length; i += 4) { const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255 / span) | 0)); d[i] = d[i + 1] = d[i + 2] = v; }
    g.putImageData(im, 0, 0); return c;
  }
  async function scan(blob, onStatus) {
    onStatus && onStatus('Cargando lector de texto…');
    await loadLib();
    const worker = await Tesseract.createWorker('spa', 1, {
      workerPath: BASE + 'worker.min.js', corePath: BASE, langPath: BASE + 'lang', gzip: true,
      logger: m => { if (!onStatus) return; if (m.status === 'recognizing text') onStatus(`Leyendo la factura… ${Math.round(m.progress * 100)}%`); else if (/loading|initializ/.test(m.status)) onStatus('Preparando el lector…'); },
    });
    try {
      await worker.setParameters({ tessedit_pageseg_mode: '4', preserve_interword_spaces: '1', user_defined_dpi: '300' });
      const canvas = await prepare(blob);
      const { data } = await worker.recognize(canvas);
      return { text: data.text || '', confidence: Math.round(data.confidence || 0) };
    } finally { worker.terminate(); }
  }
  // Descarga de antemano (para usar sin conexión): el service worker guarda los archivos
  async function preload(onStatus) {
    const files = ['tesseract.min.js', 'worker.min.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-lstm.wasm.js', 'lang/spa.traineddata.gz'];
    let i = 0; for (const f of files) { onStatus && onStatus(`Descargando ${++i}/${files.length}…`); const r = await fetch(BASE + f); if (!r.ok) throw new Error('Error al descargar ' + f); await r.arrayBuffer(); }
  }
  return { scan, preload };
})();
