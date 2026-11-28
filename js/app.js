// Mi Finca · Gestión agrícola — lógica principal
const APP_VERSION = '1.3.0';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtNum = n => Number(n).toLocaleString('es-ES');
const fmtDate = d => new Date(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDateTime = d => new Date(d).toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const toLocalInput = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
const fromLocalInput = v => v ? new Date(v).toISOString() : new Date().toISOString();

const FRUTALES = ['Aguacate', 'Mango', 'Papaya', 'Platanera', 'Naranjo', 'Limonero', 'Mandarino', 'Lima', 'Pomelo', 'Higuera', 'Níspero',
  'Guayabo', 'Vid', 'Almendro', 'Castaño', 'Olivo', 'Manzano', 'Peral', 'Ciruelo', 'Duraznero', 'Chirimoyo', 'Parchita (maracuyá)',
  'Pitaya', 'Kiwi', 'Granado', 'Moral', 'Tunera', 'Café', 'Nogal', 'Cerezo', 'Albaricoquero', 'Lichi', 'Mamey', 'Carambola', 'Feijoa'];

const S = { parcels: [], plants: [], activeId: null, map: null, layers: {}, me: null, watchId: null, urls: new Map(), installEvt: null };
const activeParcel = () => S.parcels.find(p => p.id === S.activeId) || null;
const parcelPlants = () => S.plants.filter(p => p.parcelId === S.activeId);

// ---------- UI helpers ----------
let toastT;
function toast(msg, ms = 2600) { const t = $('toast'); t.innerHTML = msg; t.hidden = false; clearTimeout(toastT); if (ms) toastT = setTimeout(() => t.hidden = true, ms); }
function hideToast() { $('toast').hidden = true; }
let sheetOnClose = null;
function openSheet(title, html, onClose) {
  $('sheetTitle').textContent = title; $('sheetBody').innerHTML = html; $('sheet').hidden = false; $('sheetBody').scrollTop = 0;
  sheetOnClose = onClose || null; return $('sheetBody');
}
function closeSheet() { $('sheet').hidden = true; $('sheetBody').innerHTML = ''; const f = sheetOnClose; sheetOnClose = null; f && f(); }
function confirmBox(msg, okLabel = 'Aceptar', danger = false) {
  return new Promise(res => {
    const prevTitle = $('sheetTitle').textContent, prevBody = $('sheetBody').innerHTML, wasOpen = !$('sheet').hidden;
    const back = (v) => { if (wasOpen) { $('sheetTitle').textContent = prevTitle; } res(v); };
    const b = openSheet('Confirmar', `<p>${msg}</p><div class="btn-row"><button class="btn" id="cfNo">Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" id="cfOk">${esc(okLabel)}</button></div>`);
    b.querySelector('#cfNo').onclick = () => { closeSheet(); back(false); };
    b.querySelector('#cfOk').onclick = () => { closeSheet(); back(true); };
  });
}
function showView(v) {
  document.querySelectorAll('.view').forEach(e => e.classList.toggle('active', e.id === 'view-' + v));
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  if (v === 'map' && S.map) setTimeout(() => S.map.invalidateSize(), 50);
  if (v === 'plants') { if (S.seg === 'catalog') renderCatalog(); else renderPlantList(); }
  if (v === 'parcels') renderParcelList();
  if (v === 'invoices') renderInvoices();
  if (v === 'settings') renderStorage();
}
async function photoURL(id, thumb = false) {
  const k = id + (thumb ? ':t' : '');
  if (S.urls.has(k)) return S.urls.get(k);
  const ph = await DB.get('photos', id); if (!ph) return null;
  const u = URL.createObjectURL(thumb && ph.thumb ? ph.thumb : ph.blob); S.urls.set(k, u); return u;
}
function ageText(from) {
  const a = new Date(from), b = new Date(); if (b < a) return 'aún no plantada';
  let y = b.getFullYear() - a.getFullYear(), m = b.getMonth() - a.getMonth(), d = b.getDate() - a.getDate();
  if (d < 0) { m--; d += new Date(b.getFullYear(), b.getMonth(), 0).getDate(); }
  if (m < 0) { y--; m += 12; }
  const pl = (n, s, p) => `${n} ${n === 1 ? s : p}`;
  if (y > 0) return pl(y, 'año', 'años') + (m ? ' y ' + pl(m, 'mes', 'meses') : '');
  if (m > 0) return pl(m, 'mes', 'meses') + (d ? ' y ' + pl(d, 'día', 'días') : '');
  return d === 0 ? 'plantada hoy' : pl(d, 'día', 'días');
}
const sortedHistory = pl => [...(pl.history || [])].sort((a, b) => new Date(a.date) - new Date(b.date));
function currentSize(pl) { const h = sortedHistory(pl).filter(e => e.heightCm != null && e.heightCm !== ''); return h.length ? h[h.length - 1] : null; }
function currentPhoto(pl) { const h = sortedHistory(pl).filter(e => e.photoId); return h.length ? h[h.length - 1] : null; }
const fmtCm = cm => cm >= 100 ? `${(cm / 100).toLocaleString('es-ES', { maximumFractionDigits: 2 })} m` : `${fmtNum(cm)} cm`;

// ---------- Datos ----------
async function loadAll() {
  S.parcels = await DB.all('parcels');
  S.plants = await DB.all('plants');
  await loadInvoices();
  await loadCatalog(); await migratePlants();
  S.activeId = await DB.getSetting('activeParcel');
  if (!activeParcel() && S.parcels.length) S.activeId = S.parcels[0].id;
}
async function setActive(id) { S.activeId = id; await DB.setSetting('activeParcel', id); renderAll(true); }
async function ensureParcel() {
  if (activeParcel()) return activeParcel();
  const p = { id: uid(), name: 'Mi finca', manual: true, createdAt: new Date().toISOString(), polygons: [] };
  await DB.put('parcels', p); S.parcels.push(p); await setActive(p.id);
  toast('Se ha creado la finca «Mi finca». Puedes añadir su referencia catastral en Parcelas.', 4000);
  return p;
}

// ---------- Mapa ----------
function initMap() {
  const map = L.map('map', { zoomControl: true, maxZoom: 22, tap: true }).setView([28.29, -16.6], 10);
  const pnoa = L.tileLayer('https://www.ign.es/wmts/pnoa-ma?layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg&TileMatrix={z}&TileCol={x}&TileRow={y}',
    { maxNativeZoom: 20, maxZoom: 22, attribution: 'PNOA © <a href="https://www.ign.es">IGN</a>' });
  const grafcan = L.tileLayer.wms('https://idecan1.grafcan.es/ServicioWMS/OrtoExpress', { layers: 'ortoexpress', format: 'image/jpeg', maxZoom: 22, attribution: 'Ortofoto © GRAFCAN' });
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxNativeZoom: 19, maxZoom: 22, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
  const cat = L.tileLayer.wms('https://ovc.catastro.meh.es/Cartografia/WMS/ServidorWMS.aspx', { layers: 'Catastro', format: 'image/png', transparent: true, maxZoom: 22, attribution: '© Catastro' });
  pnoa.addTo(map);
  L.control.layers({ 'Ortofoto PNOA (IGN)': pnoa, 'Ortofoto GRAFCAN (Canarias)': grafcan, 'Mapa OpenStreetMap': osm }, { 'Parcelas del Catastro': cat }, { position: 'topright' }).addTo(map);
  L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);
  S.layers.parcel = L.layerGroup().addTo(map);
  S.layers.plants = L.layerGroup().addTo(map);
  S.layers.ref = L.layerGroup().addTo(map);
  S.layers.me = L.layerGroup().addTo(map);
  map.on('baselayerchange', e => DB.setSetting('baseLayer', e.name));
  DB.getSetting('baseLayer').then(n => { const m = { 'Ortofoto GRAFCAN (Canarias)': grafcan, 'Mapa OpenStreetMap': osm }; if (m[n]) { map.removeLayer(pnoa); m[n].addTo(map); } });
  map.on('contextmenu', e => startAddPlant({ lat: e.latlng.lat, lng: e.latlng.lng, acc: null, manual: true }));
  S.map = map;
}
function plantIcon(pl) {
  return L.divIcon({ className: 'plant-pin', iconSize: [30, 30], iconAnchor: [15, 15], html: `<div class="dot">${plantQty(pl) > 1 ? '🌾' : '🌱'}</div><div class="lbl">${esc(pl.name)}${pl.variety ? ' · ' + esc(pl.variety) : ''}${plantQty(pl) > 1 ? ' ×' + plantQty(pl) : ''}</div>` });
}
function renderMap(fit) {
  if (!S.map) return;
  const p = activeParcel();
  S.layers.parcel.clearLayers(); S.layers.plants.clearLayers(); S.layers.ref.clearLayers();
  let bounds = null;
  if (p && p.polygons && p.polygons.length) {
    const poly = L.polygon(p.polygons, { color: '#ffd23f', weight: 3, fillColor: '#ffd23f', fillOpacity: 0.08 }).addTo(S.layers.parcel);
    poly.bindTooltip(`${esc(p.name)} · ${p.superficie ? fmtNum(p.superficie) + ' m²' : ''}`, { sticky: true });
    bounds = poly.getBounds();
  }
  if (p && p.refPoint) {
    L.marker([p.refPoint.lat, p.refPoint.lng], { icon: L.divIcon({ className: 'ref-pin', iconSize: [34, 34], iconAnchor: [17, 17], html: '<div class="dot">📍</div>' }) })
      .bindPopup(`<b>Punto de referencia</b><br>Precisión ±${Math.round(p.refPoint.acc || 0)} m<br>${fmtDateTime(p.refPoint.date)}`).addTo(S.layers.ref);
    bounds = bounds ? bounds.extend([p.refPoint.lat, p.refPoint.lng]) : L.latLngBounds([[p.refPoint.lat, p.refPoint.lng]]);
  }
  for (const pl of parcelPlants()) {
    L.marker([pl.lat, pl.lng], { icon: plantIcon(pl) }).on('click', () => showPlant(pl.id)).addTo(S.layers.plants);
    bounds = bounds ? bounds.extend([pl.lat, pl.lng]) : L.latLngBounds([[pl.lat, pl.lng]]);
  }
  if (fit) {
    if (bounds && bounds.isValid()) S.map.fitBounds(bounds.pad(0.15), { maxZoom: 19 });
    else if (p && p.centroid) S.map.setView([p.centroid.lat, p.centroid.lng], 18);
  }
}
function showMe(fix) {
  S.layers.me.clearLayers();
  L.circle([fix.lat, fix.lng], { radius: fix.acc, color: '#1a73e8', weight: 1, fillOpacity: 0.12 }).addTo(S.layers.me);
  L.marker([fix.lat, fix.lng], { icon: L.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false }).addTo(S.layers.me);
  const b = $('gpsBadge'); b.hidden = false; $('gpsAcc').textContent = `±${Math.round(fix.acc)} m`;
  b.className = 'gps-badge ' + (fix.acc <= 5 ? 'good' : fix.acc <= 15 ? 'mid' : 'bad');
}
function toggleLocate() {
  const btn = $('btnLocate');
  if (S.watchId != null) { navigator.geolocation.clearWatch(S.watchId); S.watchId = null; btn.classList.remove('on'); S.layers.me.clearLayers(); $('gpsBadge').hidden = true; return; }
  if (!('geolocation' in navigator)) return toast('GPS no disponible');
  btn.classList.add('on'); let first = true;
  S.watchId = navigator.geolocation.watchPosition(pos => {
    S.me = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy };
    showMe(S.me); if (first) { S.map.setView([S.me.lat, S.me.lng], Math.max(S.map.getZoom(), 18)); first = false; }
  }, err => { toast(err.code === 1 ? 'Permiso de ubicación denegado' : 'Sin señal GPS'); }, { enableHighAccuracy: true, maximumAge: 2000 });
}
async function getFix(purpose) {
  const target = Number(await DB.getSetting('gpsTarget', 5));
  toast(`<span class="spinner"></span> Buscando GPS para ${purpose}…`, 0);
  try {
    const fix = await Geo.bestFix({ target, timeout: 20000, onUpdate: (f, best) => { showMe(best); toast(`<span class="spinner"></span> GPS: precisión ±${Math.round(best.acc)} m (objetivo ${target} m)…`, 0); } });
    hideToast(); return fix;
  } catch (e) { hideToast(); throw e; }
}
function relInfo(pt) {
  const p = activeParcel(); const out = [];
  if (p && p.refPoint) {
    const d = Geo.distance(p.refPoint, pt), br = Geo.bearing(p.refPoint, pt);
    out.push(`A ${Geo.fmtDist(d)} al ${Geo.cardinal(br)} (${Math.round(br)}°) del punto de referencia`);
  }
  if (p && p.polygons && p.polygons.length) {
    const inside = p.polygons.some(rings => Geo.pointInRing(pt, rings[0]));
    if (!inside) out.push('⚠️ Fuera del contorno catastral de la parcela');
  }
  return out;
}

// ---------- Punto de referencia ----------
async function setReference() {
  const p = await ensureParcel();
  let fix;
  try { fix = await getFix('el punto de referencia'); } catch (e) { return toast(esc(e.message), 4500); }
  S.map.setView([fix.lat, fix.lng], Math.max(S.map.getZoom(), 19));
  const b = openSheet('Punto de referencia', `
    <dl class="kv"><dt>Precisión</dt><dd class="${fix.acc > 15 ? 'err' : ''}">±${Math.round(fix.acc)} m</dd>
    <dt>Latitud</dt><dd>${fix.lat.toFixed(6)}</dd><dt>Longitud</dt><dd>${fix.lng.toFixed(6)}</dd>
    ${fix.alt != null ? `<dt>Altitud</dt><dd>${Math.round(fix.alt)} m</dd>` : ''}</dl>
    ${p.refPoint ? '<p class="hint">Sustituirá el punto de referencia anterior. Las plantas no se mueven.</p>' : '<p class="hint">Este punto será el origen de la finca: las plantas mostrarán su distancia y dirección desde aquí.</p>'}
    <div class="btn-row"><button class="btn" id="rfRetry">↻ Repetir</button><button class="btn primary" id="rfSave">Guardar referencia</button></div>`);
  b.querySelector('#rfRetry').onclick = () => { closeSheet(); setReference(); };
  b.querySelector('#rfSave').onclick = async () => {
    p.refPoint = { lat: fix.lat, lng: fix.lng, acc: fix.acc, alt: fix.alt, date: new Date().toISOString() };
    await DB.put('parcels', p); closeSheet(); renderMap(); toast('📍 Punto de referencia guardado');
  };
}

// ---------- Plantas ----------
function photoPickerHTML(prefix) {
  return '<label>Foto</label>'
    + '<div class="btn-row"><button type="button" class="btn primary" id="' + prefix + 'Cam">📷 Cámara del teléfono</button>'
    + '<button type="button" class="btn" id="' + prefix + 'Gal">🖼️ Galería</button></div>'
    + '<button type="button" class="btn block" id="' + prefix + 'App">📹 Cámara en la app</button>'
    + '<p class="hint">La cámara del teléfono suele ser más nítida (autofoco completo). En la app puedes usar la linterna y tocar la pantalla para enfocar.</p>'
    + '<img id="' + prefix + 'Prev" class="preview" hidden alt="Vista previa">';
}
function wirePhotoPicker(root, prefix, holder, opts) {
  const show = res => { if (!res) return; holder.photo = res; const im = root.querySelector('#' + prefix + 'Prev'); im.src = URL.createObjectURL(res.blob); im.hidden = false; };
  root.querySelector('#' + prefix + 'Cam').onclick = async () => show(await Photos.fromSystemCamera(opts));
  root.querySelector('#' + prefix + 'Gal').onclick = async () => show(await Photos.fromGallery(opts));
  root.querySelector('#' + prefix + 'App').onclick = async () => show(await Photos.takeWithCamera(opts));
}
async function savePhoto(plantId, res, date, heightCm) {
  const id = uid();
  await DB.put('photos', { id, plantId, date, heightCm, blob: res.blob, thumb: res.thumb, type: 'image/jpeg' });
  return id;
}
async function addPlantHere() {
  await ensureParcel();
  let fix;
  try { fix = await getFix('la planta'); }
  catch (e) {
    const c = S.map.getCenter();
    const ok = await confirmBox(`${esc(e.message)}<br><br>¿Quieres colocar la planta en el <b>centro del mapa</b>? (también puedes mantener pulsado en el mapa)`, 'Usar centro del mapa');
    if (!ok) return; fix = { lat: c.lat, lng: c.lng, acc: null, manual: true };
  }
  startAddPlant(fix);
}
async function startAddPlant(fix) {
  await ensureParcel();
  const holder = {};
  const rel = relInfo(fix);
  const b = openSheet('Nueva planta', `
    ${plantTaxHTML('np')}
    <label for="npDate">Fecha y hora de plantación</label><input id="npDate" type="datetime-local" value="${toLocalInput(new Date())}">
    <div id="npMoon"></div>
    <label for="npSize">Tamaño (altura en cm)</label><input id="npSize" type="number" inputmode="decimal" min="0" step="1" placeholder="Ej.: 80">
    ${photoPickerHTML('np')}
    <label for="npNotes">Notas</label><textarea id="npNotes" placeholder="Patrón, procedencia, abonado…"></textarea>
    <p class="hint">📍 ${fix.lat.toFixed(6)}, ${fix.lng.toFixed(6)} ${fix.acc != null ? `· precisión ±${Math.round(fix.acc)} m` : '· colocada a mano'}${rel.length ? '<br>' + rel.map(esc).join('<br>') : ''}</p>
    <button class="btn primary block" id="npSave">💾 Guardar planta</button>`);
  const moonUpd = () => { const m = Moon.info(fromLocalInput(b.querySelector('#npDate').value)); b.querySelector('#npMoon').innerHTML = moonHTML(m); };
  b.querySelector('#npDate').oninput = moonUpd; moonUpd();
  wirePhotoPicker(b, 'np', holder, { max: 2000, q: 0.9 });
  wirePlantTax(b, 'np');
  b.querySelector('#npSave').onclick = async () => {
    const tax = readPlantTax(b, 'np'), name = tax.name;
    if (!name) { b.querySelector('#npName').focus(); return toast('Escribe la especie o el nombre de la planta'); }
    const plantedAt = fromLocalInput(b.querySelector('#npDate').value);
    const sizeV = b.querySelector('#npSize').value; const heightCm = sizeV === '' ? null : Number(sizeV);
    const pl = { id: uid(), parcelId: S.activeId, name, variety: tax.variety, lat: fix.lat, lng: fix.lng, acc: fix.acc,
      plantedAt, notes: b.querySelector('#npNotes').value.trim(), createdAt: new Date().toISOString(), history: [] };
    b.querySelector('#npSave').disabled = true;
    applyTax(pl, tax, await resolveTax(tax.name, tax.variety, tax.type));
    let photoId = null;
    if (holder.photo) photoId = await savePhoto(pl.id, holder.photo, plantedAt, heightCm);
    if (heightCm != null || photoId) pl.history.push({ id: uid(), date: plantedAt, heightCm, photoId, note: 'Plantación' });
    await DB.put('plants', pl); S.plants.push(pl);
    closeSheet(); renderMap(); toast(`🌱 «${esc(pl.name)}${pl.variety ? ' · ' + esc(pl.variety) : ''}» guardada`);
  };
}
function moonHTML(m) {
  return `<div class="moon"><div class="m-ico">${m.icon}</div><div><div class="m-name">${m.name}</div>
    <div class="m-sub">Iluminada ${m.pct}% · ${m.trend} · ${m.age} días de luna</div></div></div>`;
}
async function showPlant(id) {
  const pl = S.plants.find(x => x.id === id); if (!pl) return;
  const m = Moon.info(pl.plantedAt);
  const cs = currentSize(pl), cp = currentPhoto(pl);
  const parcel = S.parcels.find(p => p.id === pl.parcelId);
  const rel = parcel && parcel.refPoint ? (() => { const d = Geo.distance(parcel.refPoint, pl), br = Geo.bearing(parcel.refPoint, pl); return `${Geo.fmtDist(d)} al ${Geo.cardinal(br)} (${Math.round(br)}°)`; })() : null;
  const hist = sortedHistory(pl).reverse();
  const heroUrl = cp ? await photoURL(cp.photoId) : null;
  const thumbs = {}; for (const h of hist) if (h.photoId) thumbs[h.id] = await photoURL(h.photoId, true);
  const photosAsc = sortedHistory(pl).filter(h => h.photoId);
  const b = openSheet(pl.name + (pl.variety ? ` · ${pl.variety}` : '') + (plantQty(pl) > 1 ? ` ×${plantQty(pl)}` : ''), `
    ${heroUrl ? `<img class="hero" id="heroImg" src="${heroUrl}" alt="Foto actual">
      <p class="hint" style="text-align:center;margin-top:4px">Foto del ${fmtDate(cp.date)}${cp.heightCm != null ? ` · ${fmtCm(cp.heightCm)}` : ''}</p>`
      : `<div class="hero-empty"><span>🌱</span>Sin fotos todavía</div>`}
    <div class="stats">
      <div class="stat"><div class="l">Plantada</div><div class="v">${fmtDate(pl.plantedAt)}</div><div class="l">${new Date(pl.plantedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</div></div>
      <div class="stat"><div class="l">Edad</div><div class="v">${ageText(pl.plantedAt)}</div></div>
      <div class="stat"><div class="l">Tamaño actual</div><div class="v">${cs ? fmtCm(cs.heightCm) : '—'}</div>${cs ? `<div class="l">medido ${fmtDate(cs.date)}</div>` : ''}</div>
      <div class="stat"><div class="l">Desde la referencia</div><div class="v" style="font-size:1rem">${rel || '—'}</div></div>
      ${plantQtyStat(pl)}
    </div>
    ${plantVarBlock(pl)}
    <div class="l hint" style="margin-bottom:-4px">Luna el día de plantación</div>
    ${moonHTML(m)}
    ${pl.notes ? `<p><b>Notas:</b> ${esc(pl.notes)}</p>` : ''}
    <button class="btn primary block" id="pdAdd">📷 Nueva foto y tamaño</button>
    ${photosAsc.length > 1 ? `<h3>Evolución en fotos</h3><div class="strip">${photosAsc.map(h => `<figure><img data-ph="${h.photoId}" src="${thumbs[h.id]}" alt=""><figcaption>${fmtDate(h.date)}${h.heightCm != null ? '<br><b>' + fmtCm(h.heightCm) + '</b>' : ''}</figcaption></figure>`).join('')}</div>` : ''}
    <h3>Historial de tamaño y fotos</h3>
    <div class="timeline">${hist.length ? hist.map(h => `<div class="tl">
        ${h.photoId ? `<img data-ph="${h.photoId}" src="${thumbs[h.id]}" alt="">` : '<div class="noimg">📏</div>'}
        <div><div class="d">${fmtDateTime(h.date)}</div>${h.heightCm != null ? `<div class="s">${fmtCm(h.heightCm)}</div>` : ''}${h.note ? `<div class="n">${esc(h.note)}</div>` : ''}</div>
        <button class="del" data-del="${h.id}" aria-label="Borrar registro">🗑️</button></div>`).join('') : '<p class="hint">Aún no hay registros. Añade una foto o una medida.</p>'}</div>
    <p class="hint">📍 ${pl.lat.toFixed(6)}, ${pl.lng.toFixed(6)}${pl.acc != null ? ` (±${Math.round(pl.acc)} m)` : ' (a mano)'}</p>
    <div class="btn-row">
      <button class="btn" id="pdMap">🗺️ Ver en mapa</button>
      <button class="btn" id="pdEdit">✏️ Editar</button>
      <button class="btn danger" id="pdDel">🗑️ Borrar</button>
    </div>`);
  b.querySelector('#pdAdd').onclick = () => addEntry(pl);
  const pv = b.querySelector('#pdVar'); if (pv) pv.onclick = () => { showView('plants'); setSeg('catalog'); showVariety(pl.varietyId); };
  b.querySelector('#pdEdit').onclick = () => editPlant(pl);
  b.querySelector('#pdMap').onclick = () => { closeSheet(); showView('map'); S.map.setView([pl.lat, pl.lng], 20); };
  b.querySelector('#pdDel').onclick = async () => {
    if (!(await confirmBox(`¿Borrar «${esc(pl.name)}» con todo su historial y fotos?`, 'Borrar', true))) return showPlant(pl.id);
    for (const h of pl.history || []) if (h.photoId) await DB.del('photos', h.photoId);
    await DB.del('plants', pl.id); S.plants = S.plants.filter(x => x.id !== pl.id); await unlinkInvoices({ plantId: pl.id }); renderMap(); renderPlantList(); toast('Planta borrada');
  };
  b.querySelectorAll('[data-ph]').forEach(im => im.onclick = async () => viewFull(im.dataset.ph));
  if (heroUrl) b.querySelector('#heroImg').onclick = () => viewFull(cp.photoId);
  b.querySelectorAll('[data-del]').forEach(btn => btn.onclick = async () => {
    const h = pl.history.find(x => x.id === btn.dataset.del);
    if (!(await confirmBox('¿Borrar este registro' + (h.photoId ? ' y su foto' : '') + '?', 'Borrar', true))) return showPlant(pl.id);
    if (h.photoId) await DB.del('photos', h.photoId);
    pl.history = pl.history.filter(x => x.id !== h.id); await DB.put('plants', pl); showPlant(pl.id);
  });
}
async function viewFull(photoId) {
  const ph = await DB.get('photos', photoId); const u = await photoURL(photoId);
  const d = document.createElement('div'); d.className = 'fullimg';
  d.innerHTML = `<img src="${u}" alt=""><p>${fmtDateTime(ph.date)}${ph.heightCm != null ? ' · ' + fmtCm(ph.heightCm) : ''} — toca para cerrar</p>`;
  d.onclick = () => d.remove(); document.body.appendChild(d);
}
function addEntry(pl) {
  const holder = {}; const cs = currentSize(pl);
  const b = openSheet('Nueva foto y tamaño · ' + pl.name, `
    ${photoPickerHTML('ae')}
    <label for="aeSize">Tamaño ahora (altura en cm)</label><input id="aeSize" type="number" inputmode="decimal" min="0" step="1" placeholder="${cs ? 'Último: ' + cs.heightCm + ' cm' : 'Ej.: 120'}">
    <label for="aeDate">Fecha</label><input id="aeDate" type="datetime-local" value="${toLocalInput(new Date())}">
    <label for="aeNote">Nota (opcional)</label><input id="aeNote" type="text" placeholder="Ej.: primera floración">
    <button class="btn primary block" id="aeSave">💾 Guardar</button>
    <button class="btn block" id="aeBack">Volver</button>`);
  wirePhotoPicker(b, 'ae', holder, { max: 2000, q: 0.9 });
  b.querySelector('#aeBack').onclick = () => showPlant(pl.id);
  b.querySelector('#aeSave').onclick = async () => {
    const v = b.querySelector('#aeSize').value; const heightCm = v === '' ? null : Number(v);
    if (heightCm == null && !holder.photo) return toast('Añade una foto o un tamaño');
    b.querySelector('#aeSave').disabled = true;
    const date = fromLocalInput(b.querySelector('#aeDate').value);
    const photoId = holder.photo ? await savePhoto(pl.id, holder.photo, date, heightCm) : null;
    pl.history = pl.history || []; pl.history.push({ id: uid(), date, heightCm, photoId, note: b.querySelector('#aeNote').value.trim() });
    pl.updatedAt = new Date().toISOString(); await DB.put('plants', pl); toast('Guardado'); showPlant(pl.id);
  };
}
function editPlant(pl) {
  const b = openSheet('Editar · ' + pl.name, `
    ${plantTaxHTML('ep', pl)}
    <label for="epDate">Fecha y hora de plantación</label><input id="epDate" type="datetime-local" value="${toLocalInput(pl.plantedAt)}">
    <label for="epNotes">Notas</label><textarea id="epNotes">${esc(pl.notes || '')}</textarea>
    <button class="btn block" id="epMove">📍 Mover a mi posición GPS actual</button>
    <button class="btn primary block" id="epSave">💾 Guardar cambios</button>
    <button class="btn block" id="epBack">Volver</button>`);
  wirePlantTax(b, 'ep');
  let newPos = null;
  b.querySelector('#epBack').onclick = () => showPlant(pl.id);
  b.querySelector('#epMove').onclick = async () => {
    try { newPos = await getFix('mover la planta'); b.querySelector('#epMove').textContent = `📍 Nueva posición ±${Math.round(newPos.acc)} m (se aplicará al guardar)`; }
    catch (e) { toast(esc(e.message), 4000); }
  };
  b.querySelector('#epSave').onclick = async () => {
    const tax = readPlantTax(b, 'ep'); if (!tax.name) return toast('El nombre no puede estar vacío');
    applyTax(pl, tax, await resolveTax(tax.name, tax.variety, tax.type)); pl.plantedAt = fromLocalInput(b.querySelector('#epDate').value);
    pl.notes = b.querySelector('#epNotes').value.trim();
    if (newPos) { pl.lat = newPos.lat; pl.lng = newPos.lng; pl.acc = newPos.acc; }
    pl.updatedAt = new Date().toISOString(); await DB.put('plants', pl); renderMap(); showPlant(pl.id); toast('Cambios guardados');
  };
}
async function renderPlantList() {
  const q = $('plantSearch').value.trim().toLowerCase(), sort = $('plantSort').value;
  let list = parcelPlants().filter(p => !q || (p.name + ' ' + (p.variety || '') + ' ' + (p.notes || '')).toLowerCase().includes(q) || vnorm(p.name + ' ' + (p.variety || '')).includes(vnorm(q)));
  list.sort(sort === 'name' ? (a, b) => a.name.localeCompare(b.name, 'es') : sort === 'old' ? (a, b) => new Date(a.plantedAt) - new Date(b.plantedAt) : (a, b) => new Date(b.plantedAt) - new Date(a.plantedAt));
  const el = $('plantList');
  if (!activeParcel()) { el.innerHTML = '<div class="empty">Primero añade una parcela o pulsa «Añadir planta aquí» en el mapa.</div>'; return; }
  if (!list.length) { el.innerHTML = `<div class="empty">${q ? 'Ninguna planta coincide.' : 'Aún no hay plantas en esta parcela.<br>Ve al mapa y pulsa <b>🌱 Añadir planta aquí</b>.'}</div>`; return; }
  const rows = [];
  for (const p of list) {
    const cp = currentPhoto(p), cs = currentSize(p), m = Moon.info(p.plantedAt);
    const u = cp ? await photoURL(cp.photoId, true) : null;
    rows.push(`<button class="item" data-id="${p.id}">${u ? `<img class="thumb" src="${u}" alt="">` : '<div class="thumb">🌱</div>'}
      <div class="meta"><div class="title">${esc(p.name)}${p.variety ? ` <span class="sub">· ${esc(p.variety)}</span>` : ''}</div>
      <div class="sub">${fmtDate(p.plantedAt)} · ${m.icon} ${ageText(p.plantedAt)}</div>
      ${cs ? `<span class="badge">${fmtCm(cs.heightCm)}</span> ` : ''}${plantQty(p) > 1 ? `<span class="badge">×${plantQty(p)}${p.areaM2 ? ' · ' + fmtNum(p.areaM2) + ' m²' : ''}</span>` : ''}</div></button>`);
  }
  el.innerHTML = `<p class="hint">${list.length} planta${list.length === 1 ? '' : 's'}</p>` + rows.join('');
  el.querySelectorAll('.item').forEach(b => b.onclick = () => showPlant(b.dataset.id));
}

// ---------- Parcelas ----------
let lastResult = null;
async function searchCatastro() {
  const rc = $('rcInput').value; const out = $('rcResult');
  out.innerHTML = '<p><span class="spinner"></span> Consultando el Catastro…</p>'; $('btnRcSearch').disabled = true;
  try {
    const r = await Catastro.consultar(rc); lastResult = r;
    const exists = S.parcels.find(p => p.refcat14 === r.refcat14);
    out.innerHTML = `<div class="card" style="margin-top:12px;background:#f1f6ea">
      <div class="big-num">${r.superficie ? fmtNum(r.superficie) + ' m²' : 'Superficie no disponible'}</div>
      ${r.superficie ? `<div class="hint">${(r.superficie / 10000).toLocaleString('es-ES', { maximumFractionDigits: 2 })} ha · ${(r.superficie / 5248).toLocaleString('es-ES', { maximumFractionDigits: 2 })} fanegadas (Tenerife)</div>` : ''}
      <dl class="kv"><dt>Referencia</dt><dd>${esc(r.refcat)}</dd>
      ${r.direccion ? `<dt>Situación</dt><dd>${esc(r.direccion)}</dd>` : ''}
      ${r.clase ? `<dt>Clase</dt><dd>${esc(r.clase)}</dd>` : ''}
      ${r.uso ? `<dt>Uso</dt><dd>${esc(r.uso)}</dd>` : ''}
      ${r.inmuebles ? `<dt>Inmuebles</dt><dd>${r.inmuebles}</dd>` : ''}
      <dt>Contorno</dt><dd>${r.polygons.length ? '✔️ disponible' : '— no disponible'}</dd></dl>
      ${r.cultivos && r.cultivos.length ? `<details><summary>Cultivos declarados (${r.cultivos.length})</summary><ul>${r.cultivos.map(c => `<li>${esc(c.cultivo)}: ${fmtNum(c.superficie)} m²</li>`).join('')}</ul></details>` : ''}
      ${r.avisos.length ? `<p class="hint">Avisos: ${r.avisos.map(esc).join(' · ')}</p>` : ''}
      <label for="rcName">Nombre para la parcela</label><input id="rcName" type="text" value="${esc(r.paraje ? capital(r.paraje) : (r.municipio ? capital(r.municipio) : 'Mi finca'))}">
      <button class="btn primary block" id="rcSave">${exists ? 'Actualizar parcela guardada' : '✔️ Guardar parcela'}</button></div>`;
    $('rcSave').onclick = () => saveParcel(lastResult, $('rcName').value.trim() || 'Mi finca');
  } catch (e) { out.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  finally { $('btnRcSearch').disabled = false; }
}
const capital = s => String(s).toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());
async function saveParcel(r, name) {
  let p = S.parcels.find(x => x.refcat14 === r.refcat14);
  // Si la finca activa se creó a mano (sin referencia), se completa con los datos del Catastro
  if (!p) { const a = activeParcel(); if (a && a.manual && !a.refcat14) p = a; }
  const isNew = !p;
  p = Object.assign(p || { id: uid(), createdAt: new Date().toISOString() }, {
    name, manual: false, refcat: r.refcat, refcat14: r.refcat14, superficie: r.superficie, areaGrafica: r.areaGrafica, direccion: r.direccion,
    municipio: r.municipio, provincia: r.provincia, clase: r.clase, uso: r.uso, poligono: r.poligono, parcela: r.parcela, paraje: r.paraje,
    cultivos: r.cultivos, polygons: r.polygons, centroid: r.centroid, updatedAt: new Date().toISOString() });
  await DB.put('parcels', p); if (isNew && !S.parcels.includes(p)) S.parcels.push(p);
  $('rcResult').innerHTML = ''; $('rcInput').value = '';
  await setActive(p.id); showView('map'); toast(`📐 Parcela «${esc(name)}» guardada`);
}
function renderParcelList() {
  const el = $('parcelList');
  if (!S.parcels.length) { el.innerHTML = '<div class="empty">Todavía no hay parcelas. Busca una por su referencia catastral.</div>'; return; }
  el.innerHTML = S.parcels.map(p => {
    const n = S.plants.filter(x => x.parcelId === p.id).length;
    return `<div class="item ${p.id === S.activeId ? 'active-parcel' : ''}" data-id="${p.id}"><div class="thumb">📐</div>
      <div class="meta"><div class="title">${esc(p.name)}</div>
      <div class="sub">${p.superficie ? fmtNum(p.superficie) + ' m² · ' : ''}${n} planta${n === 1 ? '' : 's'}${p.refcat ? '<br>' + esc(p.refcat) : '<br>Sin referencia catastral'}</div></div>
      <button class="icon-btn" data-menu="${p.id}" aria-label="Opciones">⋯</button></div>`;
  }).join('');
  el.querySelectorAll('.item').forEach(it => it.onclick = e => { if (e.target.dataset.menu) return; setActive(it.dataset.id); showView('map'); });
  el.querySelectorAll('[data-menu]').forEach(b => b.onclick = () => parcelMenu(b.dataset.menu));
}
function parcelMenu(id) {
  const p = S.parcels.find(x => x.id === id);
  const b = openSheet(p.name, `
    <dl class="kv">${p.refcat ? `<dt>Referencia</dt><dd>${esc(p.refcat)}</dd>` : ''}${p.superficie ? `<dt>Superficie</dt><dd>${fmtNum(p.superficie)} m²</dd>` : ''}
    ${p.direccion ? `<dt>Situación</dt><dd>${esc(p.direccion)}</dd>` : ''}${p.uso ? `<dt>Uso</dt><dd>${esc(p.uso)}</dd>` : ''}
    <dt>Referencia GPS</dt><dd>${p.refPoint ? `±${Math.round(p.refPoint.acc)} m · ${fmtDate(p.refPoint.date)}` : 'sin fijar'}</dd></dl>
    <label for="pmName">Nombre</label><input id="pmName" type="text" value="${esc(p.name)}">
    <button class="btn primary block" id="pmSave">💾 Guardar nombre</button>
    <button class="btn block" id="pmUse">Usar esta parcela</button>
    ${p.refcat14 ? `<button class="btn block" id="pmRefresh">↻ Actualizar datos del Catastro</button>` : ''}
    <button class="btn danger block" id="pmDel">🗑️ Borrar parcela</button>`);
  b.querySelector('#pmSave').onclick = async () => { p.name = b.querySelector('#pmName').value.trim() || p.name; await DB.put('parcels', p); closeSheet(); renderAll(); };
  b.querySelector('#pmUse').onclick = () => { closeSheet(); setActive(p.id); showView('map'); };
  if (p.refcat14) b.querySelector('#pmRefresh').onclick = async () => {
    toast('<span class="spinner"></span> Consultando…', 0);
    try { const r = await Catastro.consultar(p.refcat); hideToast(); await saveParcel(r, p.name); closeSheet(); } catch (e) { toast(esc(e.message), 4000); }
  };
  b.querySelector('#pmDel').onclick = async () => {
    const n = S.plants.filter(x => x.parcelId === p.id).length;
    if (!(await confirmBox(`¿Borrar la parcela «${esc(p.name)}»${n ? ` y sus ${n} plantas con fotos` : ''}?`, 'Borrar', true))) return;
    for (const pl of S.plants.filter(x => x.parcelId === p.id)) { for (const h of pl.history || []) if (h.photoId) await DB.del('photos', h.photoId); await DB.del('plants', pl.id); }
    for (const pl of S.plants.filter(x => x.parcelId === p.id)) await unlinkInvoices({ plantId: pl.id });
    await unlinkInvoices({ parcelId: p.id });
    S.plants = S.plants.filter(x => x.parcelId !== p.id);
    await DB.del('parcels', p.id); S.parcels = S.parcels.filter(x => x.id !== p.id);
    await setActive(S.parcels[0] ? S.parcels[0].id : null); renderParcelList(); toast('Parcela borrada');
  };
}
function pickParcel() {
  if (!S.parcels.length) { showView('parcels'); return toast('Añade tu primera parcela'); }
  const b = openSheet('Elegir parcela', S.parcels.map(p => `<button class="item ${p.id === S.activeId ? 'active-parcel' : ''}" data-id="${p.id}" style="margin-bottom:8px">
    <div class="thumb">📐</div><div class="meta"><div class="title">${esc(p.name)}</div><div class="sub">${p.superficie ? fmtNum(p.superficie) + ' m²' : 'sin superficie'}</div></div></button>`).join('') +
    '<button class="btn block" id="ppNew">➕ Añadir otra parcela</button>');
  b.querySelectorAll('[data-id]').forEach(it => it.onclick = () => { closeSheet(); setActive(it.dataset.id); });
  b.querySelector('#ppNew').onclick = () => { closeSheet(); showView('parcels'); $('rcInput').focus(); };
}

// ---------- Copia de seguridad ----------
const blobToDataURL = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
const dataURLToBlob = async u => (await fetch(u)).blob();
async function exportData() {
  toast('<span class="spinner"></span> Preparando copia…', 0);
  const photos = [];
  for (const ph of await DB.all('photos')) photos.push({ ...ph, blob: await blobToDataURL(ph.blob), thumb: ph.thumb ? await blobToDataURL(ph.thumb) : null });
  const data = { app: 'gestion-agricola', version: APP_VERSION, exportedAt: new Date().toISOString(),
    parcels: await DB.all('parcels'), plants: await DB.all('plants'), invoices: await DB.all('invoices'), species: await DB.all('species'), varieties: await DB.all('varieties'), photos, settings: await DB.all('settings') };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const name = `mi-finca-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  hideToast();
  if (navigator.canShare && navigator.canShare({ files: [file] }) && await confirmBox('¿Compartir la copia (Drive, WhatsApp, correo…) en vez de descargarla?', 'Compartir')) {
    try { await navigator.share({ files: [file], title: 'Copia Mi Finca' }); return; } catch (e) { /* descarga */ }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  toast('Copia descargada: ' + name, 4000);
}
async function importData(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch (e) { return toast('El archivo no es una copia válida'); }
  if (data.app !== 'gestion-agricola') return toast('El archivo no es una copia de Mi Finca');
  const replace = await confirmBox(`Copia del ${fmtDateTime(data.exportedAt)}: ${data.parcels.length} parcelas, ${data.plants.length} plantas, ${(data.invoices || []).length} facturas, ${(data.varieties || []).length} variedades, ${data.photos.length} fotos.<br><br>
    <b>Aceptar</b> = sustituir todos los datos actuales. <b>Cancelar</b> = no importar.`, 'Sustituir datos', true);
  if (!replace) return;
  toast('<span class="spinner"></span> Importando…', 0);
  for (const s of ['parcels', 'plants', 'photos', 'invoices', 'species', 'varieties']) await DB.clear(s);
  for (const p of data.parcels) await DB.put('parcels', p);
  for (const p of data.plants) await DB.put('plants', p);
  for (const i of data.invoices || []) await DB.put('invoices', i);
  for (const s of data.species || []) await DB.put('species', s);
  for (const v of data.varieties || []) await DB.put('varieties', v);
  for (const ph of data.photos) await DB.put('photos', { ...ph, blob: await dataURLToBlob(ph.blob), thumb: ph.thumb ? await dataURLToBlob(ph.thumb) : null });
  for (const s of data.settings || []) await DB.put('settings', s);
  S.urls.forEach(u => URL.revokeObjectURL(u)); S.urls.clear();
  await loadAll(); renderAll(true); toast('Datos importados ✔️', 3000);
}
async function unlinkInvoices(match) {
  for (const i of S.invoices || []) {
    let ch = false; for (const k in match) if (i[k] === match[k]) { i[k] = null; ch = true; }
    if (ch) await DB.put('invoices', i);
  }
}
async function renderStorage() {
  if (navigator.storage && navigator.storage.estimate) {
    const e = await navigator.storage.estimate(); const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    $('storageInfo').textContent = `Ocupado: ${(e.usage / 1048576).toFixed(1)} MB${persisted ? ' · almacenamiento persistente ✔️' : ''}`;
  }
}

// ---------- Arranque ----------
function renderAll(fit) {
  const p = activeParcel();
  $('parcelName').textContent = p ? p.name + (p.superficie ? ` · ${fmtNum(p.superficie)} m²` : '') : 'Sin parcela';
  renderMap(fit);
  if ($('view-plants').classList.contains('active')) renderPlantList();
  if ($('view-parcels').classList.contains('active')) renderParcelList();
  if ($('view-invoices').classList.contains('active')) renderInvoices();
}
async function main() {
  $('appVersion').textContent = 'v' + APP_VERSION;
  initMap(); Photos.init();
  await loadAll();
  $('gpsTarget').value = String(await DB.getSetting('gpsTarget', 5));
  renderAll(true);
  if (!S.parcels.length) showView('parcels');
  document.querySelectorAll('.tabbar button').forEach(b => b.onclick = () => showView(b.dataset.view));
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = closeSheet);
  $('parcelPicker').onclick = pickParcel;
  $('btnLocate').onclick = toggleLocate;
  $('btnRef').onclick = setReference;
  $('btnAddPlant').onclick = addPlantHere;
  $('btnRcSearch').onclick = searchCatastro;
  $('rcInput').onkeydown = e => { if (e.key === 'Enter') searchCatastro(); };
  $('plantSearch').oninput = renderPlantList; $('plantSort').onchange = renderPlantList;
  $('segPlants').onclick = () => setSeg('plants'); $('segCatalog').onclick = () => setSeg('catalog');
  $('btnScanInv').onclick = () => invoiceForm(null, { autoPick: 'phone' });
  $('btnManualInv').onclick = () => invoiceForm(null);
  $('btnCsv').onclick = exportCSV;
  $('btnCats').onclick = manageCategories;
  $('btnOcrPre').onclick = async () => { $('btnOcrPre').disabled = true; try { await OCR.preload(t => toast('<span class="spinner"></span> ' + t, 0)); toast('✔️ Escáner listo para usar sin conexión', 3500); } catch (e) { toast('No se pudo descargar: ' + esc(e.message), 4000); } $('btnOcrPre').disabled = false; };
  $('btnExport').onclick = exportData;
  $('importFile').onchange = e => { const f = e.target.files[0]; if (f) importData(f); e.target.value = ''; };
  $('gpsTarget').onchange = e => DB.setSetting('gpsTarget', Number(e.target.value));
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.installEvt = e; $('btnInstall').hidden = false; });
  $('btnInstall').onclick = async () => { if (!S.installEvt) return; S.installEvt.prompt(); await S.installEvt.userChoice; S.installEvt = null; $('btnInstall').hidden = true; };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e));
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!had) return; // primera instalación: no hace falta recargar
      const t = $('toast'); toast('🔄 Nueva versión instalada. <b>Toca aquí para actualizar</b>', 0);
      t.style.cursor = 'pointer'; t.onclick = () => location.reload();
    });
  }
  // Parámetro ?rc=... para cargar una referencia directamente
  const rc = new URLSearchParams(location.search).get('rc');
  if (rc) { showView('parcels'); $('rcInput').value = rc; searchCatastro(); }
}
main();
