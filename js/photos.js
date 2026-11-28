// Captura de fotos: cámara del navegador (getUserMedia) con alternativa de input file (cámara del sistema / galería)
const Photos = (() => {
  const MAX = 1600, THUMB = 320, Q = 0.82;
  let stream = null, facing = 'environment', pending = null, curOpts = {};
  const $ = id => document.getElementById(id);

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
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return new Promise(res => c.toBlob(b => res(b), 'image/jpeg', q));
  }
  async function process(srcOrBlob, opts = {}) {
    const src = srcOrBlob instanceof Blob ? await loadBitmap(srcOrBlob) : srcOrBlob;
    const [full, thumb] = await Promise.all([toBlob(src, opts.max || MAX, opts.q || Q), toBlob(src, THUMB, 0.75)]);
    return { blob: full, thumb };
  }

  function stop() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } $('camera').hidden = true; }

  async function openCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nocam');
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
    const v = $('camVideo'); v.srcObject = stream; $('camera').hidden = false;
    await v.play().catch(() => {});
  }

  function pickFile(capture, opts = {}) {
    return new Promise((resolve) => {
      const inp = capture ? $('fileCapture') : $('fileGallery');
      inp.value = '';
      inp.onchange = async () => { const f = inp.files && inp.files[0]; resolve(f ? await process(f, opts) : null); };
      inp.click();
    });
  }

  // Cámara en vivo; si falla, cámara del sistema
  function takeWithCamera(opts = {}) {
    return new Promise(async (resolve) => {
      pending = resolve; curOpts = opts;
      try { await openCamera(); }
      catch (e) { pending = null; stop(); resolve(await pickFile(true, opts)); }
    });
  }

  function init() {
    $('camCancel').onclick = () => { stop(); if (pending) { pending(null); pending = null; } };
    $('camFlip').onclick = async () => { facing = facing === 'environment' ? 'user' : 'environment'; stop(); try { await openCamera(); } catch (e) { } };
    $('camShoot').onclick = async () => {
      const v = $('camVideo'); if (!v.videoWidth) return;
      const res = await process(v, curOpts); stop();
      if (pending) { pending(res); pending = null; }
    };
  }
  return { init, takeWithCamera, fromSystemCamera: o => pickFile(true, o), fromGallery: o => pickFile(false, o) };
})();
