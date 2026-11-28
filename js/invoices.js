// Facturas y gastos de la finca: foto + OCR, categorías, totales, filtros, CSV
const DEFAULT_CATS = [{ id: 'material', name: 'Material y herramientas' }, { id: 'plantas', name: 'Plantas' }, { id: 'otros', name: 'Otros' }];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const INV_PHOTO = { max: 2400, q: 0.92 };
const IF = { year: 'all', month: 'all', parcel: 'all', cat: 'all' };
const fmtEur = n => Number(n || 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
const invDateStr = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Sin fecha';
const catName = id => ((S.cats || DEFAULT_CATS).find(c => c.id === id) || { name: 'Sin categoría' }).name;
const todayISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

async function loadInvoices() {
  S.invoices = await DB.all('invoices');
  S.cats = await DB.getSetting('categories', null) || DEFAULT_CATS.map(c => ({ ...c }));
}
function filteredInvoices() {
  return (S.invoices || []).filter(i => {
    const y = i.date ? i.date.slice(0, 4) : '', m = i.date ? Number(i.date.slice(5, 7)) : 0;
    if (IF.year !== 'all' && y !== IF.year) return false;
    if (IF.month !== 'all' && m !== Number(IF.month)) return false;
    if (IF.parcel === 'none' ? i.parcelId : IF.parcel !== 'all' && i.parcelId !== IF.parcel) return false;
    if (IF.cat !== 'all' && i.category !== IF.cat) return false;
    return true;
  }).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
}

async function renderInvoices() {
  if (!S.invoices) await loadInvoices();
  const all = S.invoices;
  const years = [...new Set(all.map(i => i.date && i.date.slice(0, 4)).filter(Boolean))].sort().reverse();
  const opt = (v, t, sel) => `<option value="${esc(v)}" ${String(sel) === String(v) ? 'selected' : ''}>${esc(t)}</option>`;
  $('invFilters').innerHTML = `
    <select id="fYear" aria-label="Año">${opt('all', 'Años', IF.year)}${years.map(y => opt(y, y, IF.year)).join('')}</select>
    <select id="fMonth" aria-label="Mes">${opt('all', 'Meses', IF.month)}${MESES.map((m, i) => opt(i + 1, m[0].toUpperCase() + m.slice(1), IF.month)).join('')}</select>
    <select id="fParcel" aria-label="Parcela">${opt('all', 'Parcelas', IF.parcel)}${S.parcels.map(p => opt(p.id, p.name, IF.parcel)).join('')}${opt('none', 'Sin parcela', IF.parcel)}</select>
    <select id="fCat" aria-label="Categoría">${opt('all', 'Categorías', IF.cat)}${S.cats.map(c => opt(c.id, c.name, IF.cat)).join('')}</select>`;
  for (const [id, k] of [['fYear', 'year'], ['fMonth', 'month'], ['fParcel', 'parcel'], ['fCat', 'cat']]) $(id).onchange = e => { IF[k] = e.target.value; renderInvoices(); };
  const list = filteredInvoices();
  const total = list.reduce((s, i) => s + (i.amount || 0), 0);
  const by = {}; list.forEach(i => by[i.category] = (by[i.category] || 0) + (i.amount || 0));
  const rows = Object.entries(by).sort((a, b) => b[1] - a[1]);
  $('invSummary').innerHTML = `<div class="l">Total gastado${filterLabel()}</div><div class="big-num" id="invTotal">${fmtEur(total)}</div>
    <div class="hint" style="margin:0 0 8px">${list.length} factura${list.length === 1 ? '' : 's'}</div>
    ${rows.map(([id, v]) => `<div class="catrow"><div class="cr-top"><span>${esc(catName(id))}</span><b>${fmtEur(v)}</b></div><div class="bar"><i style="width:${total ? Math.round(v / total * 100) : 0}%"></i></div></div>`).join('')}`;
  const el = $('invList');
  if (!list.length) { el.innerHTML = `<div class="empty">${all.length ? 'Ninguna factura con estos filtros.' : 'Aún no hay facturas.<br>Pulsa <b>📷 Escanear factura</b> y haz una foto al ticket.'}</div>`; return; }
  const rowsH = [];
  for (const i of list) {
    const u = i.photoId ? await photoURL(i.photoId, true) : null;
    rowsH.push(`<button class="item" data-id="${i.id}">${u ? `<img class="thumb" src="${u}" alt="">` : '<div class="thumb">🧾</div>'}
      <div class="meta"><div class="title">${esc(i.supplier || 'Sin proveedor')}</div><div class="sub">${invDateStr(i.date)}</div>
      <span class="badge">${esc(catName(i.category))}</span></div><div class="amt">${fmtEur(i.amount)}</div></button>`);
  }
  el.innerHTML = rowsH.join('');
  el.querySelectorAll('.item').forEach(b => b.onclick = () => showInvoice(b.dataset.id));
}
function filterLabel() {
  const p = [];
  if (IF.month !== 'all') p.push(MESES[IF.month - 1]); if (IF.year !== 'all') p.push(IF.year);
  if (IF.parcel === 'none') p.push('sin parcela'); else if (IF.parcel !== 'all') { const x = S.parcels.find(q => q.id === IF.parcel); if (x) p.push(x.name); }
  if (IF.cat !== 'all') p.push(catName(IF.cat));
  return p.length ? ' · ' + esc(p.join(' · ')) : '';
}

// ---------- Formulario (alta con foto/OCR, manual o edición) ----------
function invoiceForm(inv, opts = {}) {
  const isNew = !inv; inv = inv || {};
  const holder = { photo: null, removed: false, ocr: null };
  const plantsAll = S.plants.slice().sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const parcelSel = inv.parcelId !== undefined ? inv.parcelId : (S.activeId || '');
  const existingURL = inv.photoId ? null : null;
  const b = openSheet(isNew ? 'Nueva factura' : 'Editar factura', `
    <div id="ifPhotoBox">
      <label>Foto de la factura</label>
      <div class="btn-row"><button type="button" class="btn primary" id="ifCam">📷 Cámara del teléfono</button><button type="button" class="btn" id="ifGal">🖼️ Galería</button></div>
      <button type="button" class="btn block" id="ifApp">📹 Cámara en la app</button>
      <p class="hint">La cámara del teléfono suele ser más nítida. En la app tienes linterna y puedes tocar para enfocar el ticket.</p>
      <img id="ifPrev" class="preview" hidden alt="Vista previa">
      <div id="ifOcr" class="ocr-status" hidden></div>
      <button type="button" class="btn block" id="ifScan" hidden>🔍 Escanear de nuevo</button>
    </div>
    <label for="ifSupplier">Tienda / proveedor</label><input id="ifSupplier" type="text" value="${esc(inv.supplier || '')}" placeholder="Ej.: Ferretería El Labrador" autocomplete="off">
    <label for="ifDate">Fecha de la factura</label><input id="ifDate" type="date" value="${esc(inv.date || todayISO())}">
    <label for="ifAmount">Importe total (€) *</label><input id="ifAmount" type="text" inputmode="decimal" value="${inv.amount != null ? String(inv.amount).replace('.', ',') : ''}" placeholder="0,00" autocomplete="off">
    <div id="ifCands" class="chips"></div>
    <label for="ifCat">Categoría</label><select id="ifCat">${S.cats.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}<option value="__new">➕ Nueva categoría…</option></select>
    <input id="ifNewCat" type="text" placeholder="Nombre de la nueva categoría" hidden style="margin-top:8px">
    <div id="ifPlantBox" hidden><label for="ifPlant">Planta relacionada (opcional)</label>
      <select id="ifPlant"><option value="">— Ninguna —</option>${plantsAll.map(p => `<option value="${p.id}">${esc(p.name)}${p.variety ? ' · ' + esc(p.variety) : ''}</option>`).join('')}</select></div>
    <label for="ifParcel">Parcela</label><select id="ifParcel"><option value="">— Sin parcela —</option>${S.parcels.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>
    <label for="ifNotes">Notas (opcional)</label><textarea id="ifNotes" placeholder="Qué se compró, para qué…">${esc(inv.notes || '')}</textarea>
    <button class="btn primary block" id="ifSave">💾 Guardar factura</button>
    ${isNew ? '' : '<button class="btn block" id="ifBack">Volver</button>'}`);
  const q = s => b.querySelector(s);
  q('#ifCat').value = inv.category || 'material'; q('#ifParcel').value = parcelSel || ''; q('#ifPlant').value = inv.plantId || '';
  const syncCat = () => { q('#ifPlantBox').hidden = q('#ifCat').value !== 'plantas'; q('#ifNewCat').hidden = q('#ifCat').value !== '__new'; };
  q('#ifCat').onchange = syncCat; syncCat();
  const showPrev = blob => { const im = q('#ifPrev'); im.src = URL.createObjectURL(blob); im.hidden = false; q('#ifScan').hidden = false; };
  if (inv.photoId) DB.get('photos', inv.photoId).then(ph => ph && showPrev(ph.blob));
  const showCands = list => {
    q('#ifCands').innerHTML = list && list.length > 1 ? '<span class="hint">Otros importes leídos:</span>' + list.map(v => `<button type="button" class="chip" data-v="${v}">${fmtEur(v)}</button>`).join('') : '';
    q('#ifCands').querySelectorAll('.chip').forEach(c => c.onclick = () => { q('#ifAmount').value = String(c.dataset.v).replace('.', ','); });
  };
  async function runScan() {
    if (!holder.photo && !inv.photoId) return;
    const blob = holder.photo ? holder.photo.blob : (await DB.get('photos', inv.photoId)).blob;
    const st = q('#ifOcr'); st.hidden = false; st.className = 'ocr-status'; st.innerHTML = '<span class="spinner"></span> <span id="ifOcrTxt">Preparando…</span>';
    q('#ifScan').disabled = true; q('#ifSave').disabled = true;
    try {
      const r = await OCR.scan(blob, t => { const e = q('#ifOcrTxt'); if (e) e.textContent = t; });
      const p = r.parsed || InvoiceParse.parse(r.text); holder.ocr = { text: r.text, confidence: r.confidence };
      const got = [];
      if (p.total != null) { q('#ifAmount').value = String(p.total).replace('.', ','); got.push('importe'); }
      if (p.date) { q('#ifDate').value = p.date; got.push('fecha'); }
      if (p.supplier && !q('#ifSupplier').value.trim()) { q('#ifSupplier').value = p.supplier; got.push('tienda'); }
      if (p.category && isNew && S.cats.some(c => c.id === p.category)) { q('#ifCat').value = p.category; syncCat(); got.push('categoría'); }
      showCands(p.candidates);
      const sure = got.includes('importe') && p.totalConfident;
      st.className = 'ocr-status ' + (sure ? 'ok' : 'warn');
      st.innerHTML = got.length ? (sure ? `✔️ Leído: ${got.join(', ')}. <b>Revisa los datos</b> antes de guardar.` : `⚠️ Leído: ${got.join(', ')}. ${got.includes('importe') ? (p.conflict ? '<b>Hay cifras parecidas (el ticket se ve borroso): comprueba bien el importe</b> y elige el correcto de la lista.' : '<b>No encontré la línea de TOTAL: comprueba bien el importe</b> o elige otro de la lista.') : 'Falta el importe.'}`) : '⚠️ No se pudo leer nada con claridad. Rellena los datos a mano o repite la foto con más luz.';
    } catch (e) { st.className = 'ocr-status warn'; st.innerHTML = '⚠️ No se pudo escanear (' + esc(e.message || e) + '). Puedes rellenar los datos a mano.'; }
    finally { q('#ifScan').disabled = false; q('#ifSave').disabled = false; }
  }
  const got = async res => { if (!res) return; holder.photo = res; holder.removed = false; showPrev(res.blob); await runScan(); };
  q('#ifCam').onclick = async () => got(await Photos.fromSystemCamera(INV_PHOTO));
  q('#ifGal').onclick = async () => got(await Photos.fromGallery(INV_PHOTO));
  q('#ifApp').onclick = async () => got(await Photos.takeWithCamera(INV_PHOTO));
  q('#ifScan').onclick = runScan;
  if (!isNew) q('#ifBack').onclick = () => showInvoice(inv.id);
  q('#ifSave').onclick = async () => {
    const amount = InvoiceParse.parseAmount(q('#ifAmount').value);
    if (amount == null || amount < 0) { q('#ifAmount').focus(); return toast('Escribe el importe total'); }
    let category = q('#ifCat').value;
    if (category === '__new') {
      const n = q('#ifNewCat').value.trim(); if (!n) { q('#ifNewCat').focus(); return toast('Escribe el nombre de la categoría'); }
      const ex = S.cats.find(c => c.name.toLowerCase() === n.toLowerCase());
      if (ex) category = ex.id; else { category = uid(); S.cats.push({ id: category, name: n }); await DB.setSetting('categories', S.cats); }
    }
    q('#ifSave').disabled = true;
    const rec = Object.assign(inv.id ? inv : { id: uid(), createdAt: new Date().toISOString() }, {
      supplier: q('#ifSupplier').value.trim(), date: q('#ifDate').value || null, amount, category,
      plantId: category === 'plantas' ? (q('#ifPlant').value || null) : null, parcelId: q('#ifParcel').value || null,
      notes: q('#ifNotes').value.trim(), updatedAt: new Date().toISOString() });
    if (holder.ocr) rec.ocr = { text: holder.ocr.text.slice(0, 4000), confidence: holder.ocr.confidence };
    if (holder.photo) {
      if (rec.photoId) await DB.del('photos', rec.photoId);
      rec.photoId = uid(); await DB.put('photos', { id: rec.photoId, invoiceId: rec.id, date: rec.date, blob: holder.photo.blob, thumb: holder.photo.thumb, type: 'image/jpeg' });
    }
    await DB.put('invoices', rec);
    if (!S.invoices.includes(rec)) S.invoices.push(rec);
    closeSheet(); showView('invoices'); renderInvoices(); toast('🧾 Factura guardada: ' + fmtEur(amount));
  };
  if (opts.autoPick === 'phone' || opts.autoPick === 'cam') q('#ifCam').click();
  else if (opts.autoPick === 'app') q('#ifApp').click();
  else if (opts.autoPick === 'gal') q('#ifGal').click();
}

async function showInvoice(id) {
  const inv = S.invoices.find(i => i.id === id); if (!inv) return;
  const u = inv.photoId ? await photoURL(inv.photoId) : null;
  const plant = inv.plantId && S.plants.find(p => p.id === inv.plantId), parcel = inv.parcelId && S.parcels.find(p => p.id === inv.parcelId);
  const b = openSheet(inv.supplier || 'Factura', `
    ${u ? `<img class="hero" id="invImg" src="${u}" alt="Factura">` : '<div class="hero-empty"><span>🧾</span>Sin foto</div>'}
    <div class="stats"><div class="stat"><div class="l">Importe</div><div class="v">${fmtEur(inv.amount)}</div></div>
      <div class="stat"><div class="l">Fecha</div><div class="v">${invDateStr(inv.date)}</div></div>
      <div class="stat"><div class="l">Categoría</div><div class="v" style="font-size:1rem">${esc(catName(inv.category))}</div></div>
      <div class="stat"><div class="l">Parcela</div><div class="v" style="font-size:1rem">${parcel ? esc(parcel.name) : '—'}</div></div></div>
    ${plant ? `<p><b>Planta:</b> ${esc(plant.name)}${plant.variety ? ' · ' + esc(plant.variety) : ''}</p>` : ''}
    ${inv.notes ? `<p><b>Notas:</b> ${esc(inv.notes)}</p>` : ''}
    <div class="btn-row"><button class="btn" id="ivEdit">✏️ Editar</button><button class="btn danger" id="ivDel">🗑️ Borrar</button></div>`);
  if (u) b.querySelector('#invImg').onclick = () => viewFull(inv.photoId);
  b.querySelector('#ivEdit').onclick = () => invoiceForm(inv);
  b.querySelector('#ivDel').onclick = async () => {
    if (!(await confirmBox(`¿Borrar la factura de «${esc(inv.supplier || 'sin proveedor')}» (${fmtEur(inv.amount)}) y su foto?`, 'Borrar', true))) return showInvoice(id);
    if (inv.photoId) await DB.del('photos', inv.photoId);
    await DB.del('invoices', inv.id); S.invoices = S.invoices.filter(x => x.id !== inv.id); renderInvoices(); toast('Factura borrada');
  };
}

// ---------- Categorías ----------
function manageCategories() {
  const used = id => (S.invoices || []).filter(i => i.category === id).length;
  const draw = () => {
    const b = openSheet('Categorías de gastos', `${S.cats.map(c => `<div class="row" style="margin-bottom:8px"><input type="text" data-cid="${c.id}" value="${esc(c.name)}"><button class="icon-btn" data-cdel="${c.id}" aria-label="Borrar" ${used(c.id) || ['material', 'plantas', 'otros'].includes(c.id) ? 'disabled style="opacity:.3"' : ''}>🗑️</button></div>`).join('')}
      <div class="row" style="margin-top:12px"><input type="text" id="catNew" placeholder="Nueva categoría (ej.: Riego, Abonos…)"></div>
      <button class="btn block" id="catAdd">➕ Añadir categoría</button><button class="btn primary block" id="catSave">💾 Guardar</button>
      <p class="hint">Las categorías con facturas y las básicas no se pueden borrar.</p>`);
    b.querySelector('#catAdd').onclick = async () => { const n = b.querySelector('#catNew').value.trim(); if (!n) return; S.cats.push({ id: uid(), name: n }); await DB.setSetting('categories', S.cats); draw(); };
    b.querySelectorAll('[data-cdel]').forEach(x => x.onclick = async () => { S.cats = S.cats.filter(c => c.id !== x.dataset.cdel); await DB.setSetting('categories', S.cats); draw(); });
    b.querySelector('#catSave').onclick = async () => { b.querySelectorAll('[data-cid]').forEach(i => { const c = S.cats.find(c => c.id === i.dataset.cid); if (c && i.value.trim()) c.name = i.value.trim(); }); await DB.setSetting('categories', S.cats); closeSheet(); renderInvoices(); };
  };
  draw();
}

// ---------- CSV ----------
function exportCSV() {
  const list = filteredInvoices(); if (!list.length) return toast('No hay facturas que exportar');
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
  const rows = [['Fecha', 'Proveedor', 'Categoría', 'Parcela', 'Planta', 'Importe (EUR)', 'Notas']];
  for (const i of list) {
    const pl = i.plantId && S.plants.find(p => p.id === i.plantId), pa = i.parcelId && S.parcels.find(p => p.id === i.parcelId);
    rows.push([i.date || '', i.supplier, catName(i.category), pa ? pa.name : '', pl ? pl.name : '', String(i.amount).replace('.', ','), i.notes]);
  }
  rows.push(['', '', '', '', 'TOTAL', String(Math.round(list.reduce((s, i) => s + i.amount, 0) * 100) / 100).replace('.', ','), '']);
  const csv = '\ufeff' + rows.map(r => r.map(q).join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `gastos-mi-finca-${todayISO()}.csv`; document.body.appendChild(a); a.click(); a.remove(); toast('CSV descargado');
}
