// Captura de fotos: cámara nítida (ImageCapture + autofoco) o, de forma recomendada, la cámara del teléfono.
const Photos = (() => {
  const MAX = 2000, THUMB = 320, Q = 0.9;
  let stream = null, facing = 'environment', pending = null, curOpts = {};
  let torchOn = false, cap = null, lastFocusAt = 0, streamReadyAt = 0, shooting = false;
  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const track = () => stream && stream.getVideoTracks()[0];

  async function loadBitmap(blob) {
    if ('createImageBitmap' in window) {
      try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch (e) { /* sigue */ }
    }
    return new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = rej; img.src = URL.createObjectURL(blob); });
  }
  function toBlob(src, max, q) {
    const w0 = src.width || src.videoWidth, h0 = src.height || src.videoHeight;
    const k = Math.min(1, max / Math.max(w0, h0));
    const c = document.createElement('canvas'); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
    const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, c.width, c.height);
    return new Promise(res => c.toBlob(b => res(b), 'image/jpeg', q));
  }
  async function process(srcOrBlob, opts = {}) {
    const src = srcOrBlob instanceof Blob ? await loadBitmap(srcOrBlob) : srcOrBlob;
    const [full, thumb] = await Promise.all([toBlob(src, opts.max || MAX, opts.q || Q), toBlob(src, THUMB, 0.8)]);
    return { blob: full, thumb };
  }

  function stop(opts = {}) {
    torchOn = false; cap = null;
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    const torchBtn = $('camTorch'); if (torchBtn) { torchBtn.hidden = true; torchBtn.classList.remove('on'); torchBtn.setAttribute('aria-pressed', 'false'); }
    if (opts.hide !== false) { $('camera').hidden = true; if ($('camSoft')) $('camSoft').hidden = true; }
  }

  function capsOf(t) { try { return t.getCapabilities ? t.getCapabilities() : {}; } catch (e) { return {}; } }

  async function pickDeviceId(want) {
    if (!navigator.mediaDevices.enumerateDevices) return null;
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    if (!cams.length) return null;
    const back = /back|rear|environment|trasera|posterior|world/i, front = /front|user|facing|frontal|delantera/i;
    const hit = want === 'user' ? cams.find(d => front.test(d.label)) : cams.find(d => back.test(d.label) && !front.test(d.label));
    return hit ? hit.deviceId : null;
  }

  async function applyQuality(t) {
    const caps = capsOf(t);
    const adv = {};
    if (caps.width && caps.width.max) adv.width = caps.width.max;
    if (caps.height && caps.height.max) adv.height = caps.height.max;
    if (caps.frameRate && caps.frameRate.max) adv.frameRate = Math.min(30, caps.frameRate.max);
    if (caps.focusMode) {
      if (caps.focusMode.includes('continuous')) adv.focusMode = 'continuous';
      else if (caps.focusMode.includes('single-shot')) adv.focusMode = 'single-shot';
    }
    if (caps.exposureMode && caps.exposureMode.includes('continuous')) adv.exposureMode = 'continuous';
    if (caps.whiteBalanceMode && caps.whiteBalanceMode.includes('continuous')) adv.whiteBalanceMode = 'continuous';
    if (Object.keys(adv).length) {
      try { await t.applyConstraints({ advanced: [adv] }); } catch (e) {
        const soft = {};
        if (adv.focusMode) soft.focusMode = adv.focusMode;
        if (adv.width) soft.width = Math.min(adv.width, 3840);
        if (adv.height) soft.height = Math.min(adv.height, 2160);
        try { await t.applyConstraints({ advanced: [soft] }); } catch (e2) { /* el navegador elige solo */ }
      }
    }
  }

  async function openCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nocam');
    stop({ hide: false });
    const deviceId = await pickDeviceId(facing);
    const video = { width: { ideal: 3840 }, height: { ideal: 2160 }, aspectRatio: { ideal: 3 / 4 } };
    if (deviceId) video.deviceId = { exact: deviceId };
    else video.facingMode = { ideal: facing };
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
    } catch (e) {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    }
    const t = track();
    if (t) await applyQuality(t);
    if (t && typeof ImageCapture === 'function') { try { cap = new ImageCapture(t); } catch (e) { cap = null; } }
    const v = $('camVideo'); v.srcObject = stream; v.setAttribute('playsinline', ''); v.muted = true;
    $('camera').hidden = false; if ($('camSoft')) $('camSoft').hidden = true;
    await v.play().catch(() => {});
    streamReadyAt = Date.now(); lastFocusAt = Date.now();
    const c = t ? capsOf(t) : {};
    const torchBtn = $('camTorch');
    if (torchBtn) { torchBtn.hidden = !(c.torch === true); torchBtn.classList.remove('on'); torchBtn.setAttribute('aria-pressed', 'false'); }
    setHint(c.focusMode && (c.pointsOfInterest || c.focusMode.includes('single-shot') || c.focusMode.includes('continuous'))
      ? 'Toca la pantalla para enfocar. Espera a que se vea nítido y dispara.'
      : 'Mantén el teléfono quieto un segundo antes de disparar.');
  }

  function setHint(t) { const el = $('camHint'); if (el) el.textContent = t; }

  function videoPoint(e, video) {
    const rect = video.getBoundingClientRect();
    const vw = video.videoWidth || rect.width, vh = video.videoHeight || rect.height;
    const scale = Math.min(rect.width / vw, rect.height / vh);
    const dw = vw * scale, dh = vh * scale;
    const ox = rect.left + (rect.width - dw) / 2, oy = rect.top + (rect.height - dh) / 2;
    const x = (e.clientX - ox) / dw, y = (e.clientY - oy) / dh;
    if (x < 0.02 || x > 0.98 || y < 0.02 || y > 0.98) return null;
    return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)), clientX: e.clientX, clientY: e.clientY };
  }

  async function tapFocus(e) {
    const v = $('camVideo'), t = track(); if (!t || !v) return;
    const pt = videoPoint(e, v); if (!pt) return;
    const ring = $('camFocus');
    if (ring) {
      const stage = $('camStage').getBoundingClientRect();
      ring.style.left = (pt.clientX - stage.left) + 'px'; ring.style.top = (pt.clientY - stage.top) + 'px';
      ring.hidden = false; ring.classList.remove('pop'); void ring.offsetWidth; ring.classList.add('pop');
    }
    const c = capsOf(t), adv = {};
    if (c.pointsOfInterest) adv.pointsOfInterest = [{ x: pt.x, y: pt.y }];
    if (c.focusMode) {
      if (c.focusMode.includes('single-shot')) adv.focusMode = 'single-shot';
      else if (c.focusMode.includes('manual')) adv.focusMode = 'manual';
      else if (c.focusMode.includes('continuous')) adv.focusMode = 'continuous';
    }
    if (c.exposureMode && c.exposureMode.includes('continuous')) adv.exposureMode = 'continuous';
    if (Object.keys(adv).length) { try { await t.applyConstraints({ advanced: [adv] }); } catch (err) { /* no soportado */ } }
    lastFocusAt = Date.now(); setHint('Enfocando… suelta el disparo cuando se vea nítido.');
  }

  async function toggleTorch() {
    const t = track(); if (!t) return;
    const c = capsOf(t); if (c.torch !== true) return;
    torchOn = !torchOn;
    try { await t.applyConstraints({ advanced: [{ torch: torchOn }] }); } catch (e) { torchOn = !torchOn; return; }
    $('camTorch').classList.toggle('on', torchOn); $('camTorch').setAttribute('aria-pressed', String(torchOn));
  }

  async function takeStill() {
    const v = $('camVideo'), t = track();
    // Espera un momento a que el autofoco termine (sobre todo tras abrir o tocar)
    const need = 500 - (Date.now() - Math.max(streamReadyAt, lastFocusAt));
    if (need > 40) { setHint('Enfocando…'); await sleep(Math.min(need, 800)); }
    // Foto de fotograma completo (sensor), no el recuadro de vista previa
    if (cap && cap.takePhoto) {
      try {
        let settings;
        try {
          const pc = cap.getPhotoCapabilities && await cap.getPhotoCapabilities();
          if (pc) {
            settings = {};
            if (pc.imageWidth && pc.imageWidth.max) settings.imageWidth = pc.imageWidth.max;
            if (pc.imageHeight && pc.imageHeight.max) settings.imageHeight = pc.imageHeight.max;
          }
        } catch (e) { settings = undefined; }
        const blob = await Promise.race([
          settings && Object.keys(settings).length ? cap.takePhoto(settings) : cap.takePhoto(),
          sleep(4000).then(() => Promise.reject(new Error('timeout'))),
        ]);
        if (blob && blob.size > 1000) return blob;
      } catch (e) { /* pasamos al fotograma de vídeo */ }
    }
    if (cap && cap.grabFrame) {
      try {
        const bmp = await cap.grabFrame();
        const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
        c.getContext('2d').drawImage(bmp, 0, 0);
        const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.95));
        if (blob) return blob;
      } catch (e) { /* lienzo */ }
    }
    if (!v.videoWidth) throw new Error('La cámara aún no está lista');
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    return new Promise(r => c.toBlob(r, 'image/jpeg', 0.95));
  }

  // Variación laplaciana: avisa si la foto parece borrosa (no molesta en imágenes casi lisas)
  async function isSoft(srcOrBlob) {
    try {
      const src = srcOrBlob instanceof Blob ? await loadBitmap(srcOrBlob) : srcOrBlob;
      const w0 = src.width || src.videoWidth, h0 = src.height || src.videoHeight;
      const w = 320, h = Math.max(2, Math.round(w * h0 / w0));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h).data, n = w * h, gray = new Float32Array(n);
      let min = 255, max = 0;
      for (let i = 0; i < n; i++) { const y = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114; gray[i] = y; if (y < min) min = y; if (y > max) max = y; }
      if (max - min < 28) return false;
      let mean = 0, count = 0;
      const lap = [];
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const L = 8 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w] - gray[i - w - 1] - gray[i - w + 1] - gray[i + w - 1] - gray[i + w + 1];
        lap.push(L); mean += L; count++;
      }
      mean /= count; let v = 0; for (const L of lap) v += (L - mean) * (L - mean);
      return (v / count) < 55;
    } catch (e) { return false; }
  }

  function pickFile(capture, opts = {}) {
    return new Promise((resolve) => {
      const inp = capture ? $('fileCapture') : $('fileGallery');
      inp.value = '';
      const done = async ev => {
        inp.removeEventListener('change', onChange); inp.removeEventListener('cancel', onCancel);
        if (!ev || ev.type === 'cancel') return resolve(null);
        const f = inp.files && inp.files[0]; resolve(f ? await process(f, opts) : null);
      };
      const onChange = e => done(e), onCancel = () => done(null);
      inp.addEventListener('change', onChange, { once: true });
      inp.addEventListener('cancel', onCancel, { once: true });
      inp.click();
    });
  }

  function takeWithCamera(opts = {}) {
    return new Promise(async (resolve) => {
      pending = resolve; curOpts = opts; shooting = false;
      try { await openCamera(); }
      catch (e) { pending = null; stop(); resolve(await pickFile(true, opts)); }
    });
  }

  function finish(res) {
    stop();
    if (pending) { const p = pending; pending = null; p(res); }
  }

  async function onShoot() {
    if (shooting) return;
    const v = $('camVideo'); if (!v.videoWidth) return;
    shooting = true; $('camShoot').disabled = true; setHint('Capturando…');
    try {
      const raw = await takeStill();
      const res = await process(raw, curOpts);
      if (await isSoft(res.blob)) {
        stop({ hide: false });
        const soft = $('camSoft'), img = $('camSoftImg');
        if (soft && img) { img.src = URL.createObjectURL(res.blob); soft.hidden = false; soft.dataset.ready = '1'; soft._res = res; return; }
      }
      finish(res);
    } catch (e) { setHint('No se pudo hacer la foto. Prueba otra vez o usa la cámara del teléfono.'); }
    finally { shooting = false; $('camShoot').disabled = false; }
  }

  function init() {
    $('camCancel').onclick = () => finish(null);
    $('camFlip').onclick = async () => { facing = facing === 'environment' ? 'user' : 'environment'; torchOn = false; try { await openCamera(); } catch (e) { } };
    $('camShoot').onclick = onShoot;
    $('camTorch').onclick = toggleTorch;
    $('camNative').onclick = async () => {
      const opts = curOpts, p = pending; pending = null; stop();
      const res = await pickFile(true, opts);
      if (p) p(res);
    };
    $('camUse').onclick = () => { const res = $('camSoft')._res; $('camSoft')._res = null; finish(res || null); };
    $('camRetry').onclick = async () => { $('camSoft').hidden = true; $('camSoft')._res = null; try { await openCamera(); } catch (e) { finish(null); } };
    $('camStage').addEventListener('click', ev => { if (ev.target.closest('button')) return; tapFocus(ev); });
  }

  return { init, takeWithCamera, fromSystemCamera: o => pickFile(true, o), fromGallery: o => pickFile(false, o), process };
})();
