// Catálogo de variedades: especies/cultivos (papa, tomate, aguacate…) con varias variedades y sus rasgos, comparador y plantaciones en fila/bancal.
const SPECIES_TYPES = {
  frutal: { l: 'Frutal', i: '🍊' }, hortaliza: { l: 'Hortaliza / verdura', i: '🥕' },
  ornamental: { l: 'Planta / ornamental', i: '🌺' }, aromatica: { l: 'Aromática', i: '🌿' } };
const TRAITS = [
  { k: 'colorPiel', l: 'Color de la piel', ph: 'Ej.: negra' }, { k: 'colorCarne', l: 'Color de la carne / pulpa', ph: 'Ej.: amarilla' },
  { k: 'forma', l: 'Forma y tamaño', ph: 'Ej.: ovalada, mediana' }, { k: 'cicloDias', l: 'Ciclo (días hasta cosecha)', num: true, unit: ' d', ph: 'Ej.: 120' },
  { k: 'epocaSiembra', l: 'Época de siembra / plantación', ph: 'Ej.: oct–ene' }, { k: 'epocaCosecha', l: 'Época de cosecha', ph: 'Ej.: abr–jun' },
  { k: 'uso', l: 'Uso', ph: 'Ej.: guisar, freír, arrugadas' }, { k: 'resistencia', l: 'Resistencia a plagas / enfermedades', ph: 'Ej.: sensible a mildiu' },
  { k: 'produccion', l: 'Producción', ph: 'Ej.: alta, 2 kg/planta' }, { k: 'sabor', l: 'Sabor', ph: 'Ej.: intenso' },
  { k: 'origen', l: 'Origen / proveedor', ph: 'Ej.: vivero Isora, semilla propia' } ];
const LAYOUTS = { individual: 'Planta individual', fila: 'Fila / línea', bancal: 'Bancal / cama' };
const HORT_RE = /^(papa|patata|tomate|lechuga|zanahoria|cebolla|calabac|pimiento|millo|maiz|batata|boniato|col\b|repollo|coliflor|brocoli|ajo|judia|haba|guisante|pepino|berenjena|calabaza|puerro|acelga|rabano|remolacha|sandia|melon|espinaca|apio|nabo|chayote)/;
const AROM_RE = /^(romero|albahaca|hierbabuena|menta|oregano|tomillo|lavanda|perejil|cilantro|salvia|laurel|eneldo|ruda|poleo|manzanilla)/;
const ORN_RE = /^(rosal|geranio|buganvilla|hibisco|aloe|palmera|drago|girasol|cactus|suculenta|jazmin|begonia|helecho|margarita|clavel|orquidea)/;
// Variedades de ejemplo (orientativas: edítalas con tus datos)
const SEED_CATALOG = [
  { name: 'Papa', type: 'hortaliza', varieties: [
    { name: 'Bonita', t: { colorPiel: 'Clara (blanca-amarillenta)', uso: 'Guisar, cocer' } },
    { name: 'Negra', t: { colorPiel: 'Oscura (negra)', colorCarne: 'Amarilla', uso: 'Arrugadas, cocer' } },
    { name: 'Azucena', t: {} }, { name: 'Colorada', t: { colorPiel: 'Roja' } },
    { name: 'Spunta', t: { colorPiel: 'Amarilla clara', forma: 'Alargada-ovalada', uso: 'Freír, cocer' } } ] },
  { name: 'Tomate', type: 'hortaliza', varieties: [
    { name: 'Cherry', t: { forma: 'Pequeño, redondo', uso: 'Ensalada' } }, { name: 'Corazón de buey', t: { forma: 'Grande, acostillado', uso: 'Ensalada' } },
    { name: 'Pera', t: { forma: 'Alargado', uso: 'Salsa, conserva' } } ] },
  { name: 'Aguacate', type: 'frutal', varieties: [
    { name: 'Hass', t: { colorPiel: 'Rugosa, verde que oscurece al madurar', forma: 'Ovalada' } }, { name: 'Fuerte', t: { colorPiel: 'Lisa, verde' } },
    { name: 'Bacon', t: {} }, { name: 'Zutano', t: {} } ] },
  { name: 'Mango', type: 'frutal', varieties: [{ name: 'Keitt', t: {} }, { name: 'Osteen', t: {} }, { name: 'Kent', t: {} }, { name: 'Tommy Atkins', t: {} }] },
  { name: 'Platanera', type: 'frutal', varieties: [{ name: 'Gran Enano', t: {} }, { name: 'Pequeña Enana', t: {} }] },
  { name: 'Vid', type: 'frutal', varieties: [{ name: 'Listán negro', t: {} }, { name: 'Listán blanco', t: {} }, { name: 'Malvasía', t: {} }] },
];

const vnorm = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const vcap = s => { s = String(s).trim().replace(/\s+/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); };
function guessType(name) { const n = vnorm(name); return HORT_RE.test(n) ? 'hortaliza' : AROM_RE.test(n) ? 'aromatica' : ORN_RE.test(n) ? 'ornamental' : 'frutal'; }
const speciesById = id => (S.species || []).find(s => s.id === id);
const varietyById = id => (S.varieties || []).find(v => v.id === id);
const findSpecies = name => (S.species || []).find(s => vnorm(s.name) === vnorm(name));
const varietiesOf = spId => (S.varieties || []).filter(v => v.speciesId === spId).sort((a, b) => a.name.localeCompare(b.name, 'es'));
const plantQty = p => Math.max(1, Number(p.quantity) || 1);

async function loadCatalog() { S.species = await DB.all('species'); S.varieties = await DB.all('varieties'); }

async function resolveTax(name, varName, type) {
  let sp = findSpecies(name), createdS = false, createdV = false;
  if (!sp) { sp = { id: uid(), name: vcap(name), type: type || guessType(name), notes: '', createdAt: new Date().toISOString() }; await DB.put('species', sp); S.species.push(sp); createdS = true; }
  let v = null;
  if (varName && varName.trim()) {
    v = (S.varieties || []).find(x => x.speciesId === sp.id && vnorm(x.name) === vnorm(varName));
    if (!v) { v = { id: uid(), speciesId: sp.id, name: vcap(varName), traits: {}, notes: '', createdAt: new Date().toISOString() }; await DB.put('varieties', v); S.varieties.push(v); createdV = true; }
  }
  return { sp, v, createdS, createdV };
}
// Plantas guardadas antes de existir el catálogo: crea su especie/variedad (idempotente)
async function migratePlants() {
  let changed = 0;
  for (const p of S.plants) {
    if (p.speciesId || !p.name) { if (!p.quantity) { p.quantity = 1; } continue; }
    const r = await resolveTax(p.name, p.variety || '');
    p.speciesId = r.sp.id; p.name = r.sp.name; p.variety = r.v ? r.v.name : (p.variety || ''); p.varietyId = r.v ? r.v.id : null; p.quantity = p.quantity || 1; if (!p.layout) p.layout = 'individual';
    await DB.put('plants', p); changed++;
  }
  return changed;
}
async function seedCatalog() {
  let sp = 0, va = 0;
  for (const s of SEED_CATALOG) {
    let spec = findSpecies(s.name);
    if (!spec) { spec = { id: uid(), name: s.name, type: s.type, notes: 'Variedades de ejemplo: revisa y corrige con tus datos.', createdAt: new Date().toISOString() }; await DB.put('species', spec); S.species.push(spec); sp++; }
    for (const v of s.varieties) {
      const ex = (S.varieties || []).find(x => x.speciesId === spec.id && vnorm(x.name) === vnorm(v.name));
      if (ex) { // ya existe (p. ej. creada al migrar tus plantas): solo rellena rasgos vacíos
        let ch = false; ex.traits = ex.traits || {};
        for (const k in v.t) if (!ex.traits[k]) { ex.traits[k] = v.t[k]; ch = true; }
        if (ch) await DB.put('varieties', ex);
        continue;
      }
      const rec = { id: uid(), speciesId: spec.id, name: v.name, traits: { ...v.t }, notes: '', createdAt: new Date().toISOString() };
      await DB.put('varieties', rec); S.varieties.push(rec); va++;
    }
  }
  return { sp, va };
}

// ---------- Estadísticas ----------
function varStats(v) {
  const pls = S.plants.filter(p => p.varietyId === v.id);
  const sizes = pls.map(p => currentSize(p)).filter(Boolean).map(s => Number(s.heightCm)).filter(x => isFinite(x));
  return { plantings: pls, n: pls.length, plants: pls.reduce((s, p) => s + plantQty(p), 0), area: pls.reduce((s, p) => s + (Number(p.areaM2) || 0), 0),
    avgCm: sizes.length ? Math.round(sizes.reduce((a, b) => a + b, 0) / sizes.length) : null,
    last: pls.length ? pls.map(p => p.plantedAt).sort().pop() : null };
}
function speciesStats(sp) { const vs = varietiesOf(sp.id); const pls = S.plants.filter(p => p.speciesId === sp.id); return { vs, n: pls.length, plants: pls.reduce((s, p) => s + plantQty(p), 0) }; }
const traitSummary = v => [v.traits.colorPiel && ('Piel ' + v.traits.colorPiel.toLowerCase()), v.traits.cicloDias && (v.traits.cicloDias + ' d'), v.traits.uso].filter(Boolean).join(' · ');

// ---------- Formulario de planta: especie + variedad + cantidad ----------
function plantTaxHTML(p, pl) {
  pl = pl || {};
  return `<label for="${p}Name">Especie / cultivo *</label>
    <input id="${p}Name" type="text" list="${p}SpL" value="${esc(pl.name || '')}" placeholder="Ej.: Papa, Aguacate…" autocomplete="off"><datalist id="${p}SpL"></datalist>
    <div id="${p}TypeBox" hidden><label for="${p}Type">Tipo (especie nueva)</label><select id="${p}Type">${Object.entries(SPECIES_TYPES).map(([k, t]) => `<option value="${k}">${t.i} ${t.l}</option>`).join('')}</select></div>
    <label for="${p}Var">Variedad</label>
    <input id="${p}Var" type="text" list="${p}VarL" value="${esc(pl.variety || '')}" placeholder="Ej.: Negra, Hass…" autocomplete="off"><datalist id="${p}VarL"></datalist>
    <div id="${p}VarInfo" class="hint"></div>
    <label for="${p}Lay">Disposición</label>
    <select id="${p}Lay">${Object.entries(LAYOUTS).map(([k, l]) => `<option value="${k}" ${pl.layout === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <div class="row"><div><label for="${p}Qty">Nº de plantas</label><input id="${p}Qty" type="number" inputmode="numeric" min="1" step="1" value="${pl.quantity || 1}"></div>
      <div><label for="${p}Area">Superficie (m²)</label><input id="${p}Area" type="number" inputmode="decimal" min="0" step="0.1" value="${pl.areaM2 != null && pl.areaM2 !== '' ? pl.areaM2 : ''}" placeholder="opcional"></div></div>`;
}
function wirePlantTax(root, p) {
  const q = s => root.querySelector('#' + p + s);
  const names = [...new Set([...(S.species || []).map(s => s.name), ...FRUTALES])];
  q('SpL').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
  const refresh = () => {
    const name = q('Name').value.trim(), sp = findSpecies(name);
    q('VarL').innerHTML = sp ? varietiesOf(sp.id).map(v => `<option value="${esc(v.name)}">`).join('') : '';
    q('TypeBox').hidden = !name || !!sp; if (!sp && name) q('Type').value = guessType(name);
    const vn = q('Var').value.trim(), v = sp && vn && (S.varieties || []).find(x => x.speciesId === sp.id && vnorm(x.name) === vnorm(vn));
    q('VarInfo').innerHTML = v ? (traitSummary(v) ? '🌿 ' + esc(traitSummary(v)) : '') : (vn && sp ? 'Variedad nueva: se añadirá al catálogo.' : '');
  };
  q('Name').oninput = refresh; q('Var').oninput = refresh; refresh();
}
function readPlantTax(root, p) {
  const q = s => root.querySelector('#' + p + s), area = q('Area').value;
  return { name: q('Name').value.trim(), variety: q('Var').value.trim(), type: q('TypeBox').hidden ? null : q('Type').value, layout: q('Lay').value,
    quantity: Math.max(1, Math.round(Number(q('Qty').value) || 1)), areaM2: area === '' ? null : Number(area) };
}
function applyTax(pl, t, r) {
  pl.name = r.sp.name; pl.variety = r.v ? r.v.name : ''; pl.speciesId = r.sp.id; pl.varietyId = r.v ? r.v.id : null;
  pl.layout = t.layout; pl.quantity = t.quantity; pl.areaM2 = t.areaM2;
}
function plantVarBlock(pl) {
  const v = pl.varietyId && varietyById(pl.varietyId); if (!v) return '';
  const rows = TRAITS.filter(t => v.traits[t.k]).map(t => `<dt>${esc(t.l)}</dt><dd>${esc(v.traits[t.k])}${t.unit && /^\d+$/.test(String(v.traits[t.k])) ? t.unit : ''}</dd>`).join('');
  return `<div class="card" style="margin:8px 0"><b>🌿 Variedad: ${esc(v.name)}</b>${rows ? `<dl class="kv">${rows}</dl>` : '<p class="hint">Sin rasgos todavía.</p>'}
    <button class="btn block" id="pdVar">Ver ficha de la variedad</button></div>`;
}
function plantQtyStat(pl) {
  if (plantQty(pl) <= 1 && !pl.areaM2) return '';
  return `<div class="stat" style="grid-column:1/-1"><div class="l">${esc(LAYOUTS[pl.layout] || 'Plantación')}</div><div class="v">${plantQty(pl)} plantas${pl.areaM2 ? ` · ${fmtNum(pl.areaM2)} m²` : ''}</div></div>`;
}

// ---------- Panel Variedades ----------
const CT = { q: '', type: 'all' };
function setSeg(seg) {
  S.seg = seg; $('segPlants').classList.toggle('active', seg === 'plants'); $('segCatalog').classList.toggle('active', seg === 'catalog');
  $('plantsPanel').hidden = seg !== 'plants'; $('catalogPanel').hidden = seg !== 'catalog';
  if (seg === 'catalog') renderCatalog(); else renderPlantList();
}
async function renderCatalog() {
  const el = $('catalogPanel'); const q = vnorm(CT.q);
  let list = (S.species || []).filter(sp => (CT.type === 'all' || sp.type === CT.type) && (!q || vnorm(sp.name).includes(q) || varietiesOf(sp.id).some(v => vnorm(v.name).includes(q))))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const head = `<div class="row"><input id="ctSearch" type="search" placeholder="Buscar especie o variedad…" value="${esc(CT.q)}" autocomplete="off">
      <select id="ctType" aria-label="Tipo"><option value="all">Todos los tipos</option>${Object.entries(SPECIES_TYPES).map(([k, t]) => `<option value="${k}" ${CT.type === k ? 'selected' : ''}>${t.i} ${t.l}</option>`).join('')}</select></div>
    <div class="btn-row"><button class="btn primary" id="ctNewSp">➕ Especie</button><button class="btn" id="ctNewVar">➕ Variedad</button></div>`;
  let body = '';
  if (!(S.species || []).length) body = `<div class="empty">Aún no hay especies ni variedades.<br>Crea la primera o carga unas de ejemplo para empezar.</div><button class="btn block" id="ctSeed">🌱 Cargar variedades de ejemplo (papas, tomates, aguacates…)</button>`;
  else if (!list.length) body = '<div class="empty">Nada coincide con la búsqueda.</div>';
  else {
    const parts = [];
    for (const sp of list) {
      const st = speciesStats(sp), t = SPECIES_TYPES[sp.type] || SPECIES_TYPES.frutal;
      const vrows = [];
      for (const v of st.vs) {
        const vs = varStats(v), u = v.photoId ? await photoURL(v.photoId, true) : null;
        vrows.push(`<button class="item" data-var="${v.id}">${u ? `<img class="thumb" src="${u}" alt="">` : `<div class="thumb">${t.i}</div>`}
          <div class="meta"><div class="title">${esc(v.name)}</div><div class="sub">${esc(traitSummary(v)) || 'Sin rasgos todavía'}</div>
          ${vs.n ? `<span class="badge">${vs.plants} planta${vs.plants === 1 ? '' : 's'} · ${vs.n} plantación${vs.n === 1 ? '' : 'es'}</span>` : ''}</div></button>`);
      }
      parts.push(`<div class="card sp-card"><button class="sp-head" data-sp="${sp.id}"><span class="sp-ico">${t.i}</span>
        <span class="sp-t"><b>${esc(sp.name)}</b><span class="sub">${t.l} · ${st.vs.length} variedad${st.vs.length === 1 ? '' : 'es'}${st.plants ? ` · ${st.plants} plantada${st.plants === 1 ? '' : 's'}` : ''}</span></span><span>✏️</span></button>
        <div class="list" style="margin-top:6px">${vrows.join('') || '<p class="hint">Sin variedades. Añade la primera.</p>'}</div>
        <div class="btn-row"><button class="btn" data-addvar="${sp.id}">➕ Variedad</button>${st.vs.length >= 2 ? `<button class="btn primary" data-cmp="${sp.id}">⚖️ Comparar (${st.vs.length})</button>` : ''}</div></div>`);
    }
    body = parts.join('') + `<button class="btn block" id="ctSeed">🌱 Añadir variedades de ejemplo que falten</button>`;
  }
  el.innerHTML = head + `<div style="margin-top:10px">${body}</div>`;
  const s = $('ctSearch'); s.oninput = () => { CT.q = s.value; const pos = s.selectionStart; renderCatalog().then(() => { const n = $('ctSearch'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { } }); };
  $('ctType').onchange = e => { CT.type = e.target.value; renderCatalog(); };
  $('ctNewSp').onclick = () => speciesForm(null); $('ctNewVar').onclick = () => varietyForm(null);
  const seed = $('ctSeed'); if (seed) seed.onclick = async () => { const r = await seedCatalog(); toast(r.va || r.sp ? `🌱 Añadidas ${r.sp} especies y ${r.va} variedades` : 'Ya tienes todas las de ejemplo'); renderCatalog(); };
  el.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => speciesForm(speciesById(b.dataset.sp)));
  el.querySelectorAll('[data-var]').forEach(b => b.onclick = () => showVariety(b.dataset.var));
  el.querySelectorAll('[data-addvar]').forEach(b => b.onclick = () => varietyForm(null, b.dataset.addvar));
  el.querySelectorAll('[data-cmp]').forEach(b => b.onclick = () => compareVarieties(b.dataset.cmp));
}

function speciesForm(sp) {
  const isNew = !sp; sp = sp || { name: '', type: 'hortaliza', notes: '' };
  const b = openSheet(isNew ? 'Nueva especie' : 'Especie · ' + sp.name, `
    <label for="spName">Nombre del cultivo *</label><input id="spName" type="text" value="${esc(sp.name)}" placeholder="Ej.: Papa" autocomplete="off">
    <label for="spType">Tipo</label><select id="spType">${Object.entries(SPECIES_TYPES).map(([k, t]) => `<option value="${k}" ${sp.type === k ? 'selected' : ''}>${t.i} ${t.l}</option>`).join('')}</select>
    <label for="spNotes">Notas</label><textarea id="spNotes">${esc(sp.notes || '')}</textarea>
    <button class="btn primary block" id="spSave">💾 Guardar</button>${isNew ? '' : '<button class="btn danger block" id="spDel">🗑️ Borrar especie y sus variedades</button>'}`);
  b.querySelector('#spName').oninput = e => { if (isNew) b.querySelector('#spType').value = guessType(e.target.value); };
  b.querySelector('#spSave').onclick = async () => {
    const name = b.querySelector('#spName').value.trim(); if (!name) return toast('Escribe el nombre');
    const dup = findSpecies(name); if (dup && dup.id !== sp.id) return toast('Ya existe esa especie');
    const rec = isNew ? { id: uid(), createdAt: new Date().toISOString() } : sp; const oldName = rec.name;
    Object.assign(rec, { name: vcap(name), type: b.querySelector('#spType').value, notes: b.querySelector('#spNotes').value.trim() });
    await DB.put('species', rec); if (isNew) S.species.push(rec);
    if (!isNew && oldName !== rec.name) for (const p of S.plants.filter(p => p.speciesId === rec.id)) { p.name = rec.name; await DB.put('plants', p); }
    closeSheet(); renderCatalog(); renderMap(); toast('Especie guardada');
  };
  if (!isNew) b.querySelector('#spDel').onclick = async () => {
    const n = varietiesOf(sp.id).length, pn = S.plants.filter(p => p.speciesId === sp.id).length;
    if (!(await confirmBox(`¿Borrar «${esc(sp.name)}» y sus ${n} variedades? ${pn ? `Las ${pn} plantaciones se mantienen (sin vincular al catálogo).` : ''}`, 'Borrar', true))) return speciesForm(sp);
    for (const v of varietiesOf(sp.id)) await removeVariety(v, true);
    for (const p of S.plants.filter(p => p.speciesId === sp.id)) { p.speciesId = null; p.varietyId = null; await DB.put('plants', p); }
    await DB.del('species', sp.id); S.species = S.species.filter(x => x.id !== sp.id); closeSheet(); renderCatalog(); toast('Especie borrada');
  };
}
async function removeVariety(v, quiet) {
  if (v.photoId) await DB.del('photos', v.photoId);
  for (const p of S.plants.filter(p => p.varietyId === v.id)) { p.varietyId = null; await DB.put('plants', p); }
  await DB.del('varieties', v.id); S.varieties = S.varieties.filter(x => x.id !== v.id);
  if (!quiet) { closeSheet(); renderCatalog(); toast('Variedad borrada'); }
}
const MONTH_FILL = {
  enero: 'enero', ene: 'enero', febrero: 'febrero', feb: 'febrero', marzo: 'marzo', mar: 'marzo',
  abril: 'abril', abr: 'abril', mayo: 'mayo', may: 'mayo', junio: 'junio', jun: 'junio',
  julio: 'julio', jul: 'julio', agosto: 'agosto', ago: 'agosto',
  septiembre: 'septiembre', setiembre: 'septiembre', sept: 'septiembre', sep: 'septiembre',
  octubre: 'octubre', oct: 'octubre', noviembre: 'noviembre', nov: 'noviembre',
  diciembre: 'diciembre', dic: 'diciembre'
};
const MONTH_ALT = 'enero|ene\\.?|febrero|feb\\.?|marzo|mar\\.?|abril|abr\\.?|mayo|may\\.?|junio|jun\\.?|julio|jul\\.?|agosto|ago\\.?|septiembre|setiembre|sept?\\.?|octubre|oct\\.?|noviembre|nov\\.?|diciembre|dic\\.?';
const USO_WORDS = /guisar|fre[ií]r|asar|ensalada|cocer|cocido|pur[eé]|arrugar|arrugadas?|salsa|conserva|fresco|chips|harina|cocinar|caldoso|zumo|jugo|fruta|horno|plancha|crudo|guiso/gi;
function vlow(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
function tidy(s) { return String(s || '').replace(/\s+/g, ' ').trim().replace(/^[,;.:\-–—\s]+|[,;.:\-–—\s]+$/g, ''); }
function monthsIn(s) {
  const found = []; let m; const re = new RegExp(MONTH_ALT, 'gi');
  while ((m = re.exec(s))) {
    const k = vlow(m[0]).replace(/\./g, '');
    const canon = MONTH_FILL[k] || MONTH_FILL[k.slice(0, 3)];
    if (canon && !found.includes(canon)) found.push(canon);
  }
  if (!found.length) return '';
  return found.length === 1 ? found[0] : found[0] + '–' + found[found.length - 1];
}
function parseTraitText(raw) {
  const orig = String(raw || '').replace(/\s+/g, ' ').trim();
  const fields = {}, used = [];
  if (!orig) return { fields, used };
  const take = (key, value, matchStr) => {
    const v = tidy(value); if (!v || fields[key]) return;
    fields[key] = v; if (matchStr) used.push(matchStr);
  };
  let m;

  const cicloPat = /(?:ciclo(?:\s+de)?\s+)?(\d+)\s*(d[ií]as?|semanas?|meses?)/gi;
  while ((m = cicloPat.exec(orig))) {
    let n = +m[1]; const u = vlow(m[2]);
    if (/semana/.test(u)) n *= 7; else if (/mes/.test(u)) n *= 30;
    if (n > 0 && n < 2000) { take('cicloDias', String(n), m[0]); break; }
  }

  const range = '((?:' + MONTH_ALT + ')(?:\\s*(?:,|y|e|o|a|al|hasta|–|-|\\/)\\s*(?:' + MONTH_ALT + '))*)';
  const siembraPat = new RegExp('(?:se\\s+siembra[n]?|siembras?|plantaci[oó]n|se\\s+planta[n]?|epoca(?:\\s+de)?\\s+siembra)(?:\\s+en)?(?:\\s+de)?(?:\\s+entre)?\\s+' + range, 'gi');
  const cosechaPat = new RegExp('(?:se\\s+cosecha[n]?|cosechas?|epoca(?:\\s+de)?\\s+cosecha|recolecci[oó]n)(?:\\s+en)?(?:\\s+de)?(?:\\s+entre)?\\s+' + range, 'gi');
  if ((m = siembraPat.exec(orig))) { const mo = monthsIn(m[1]); take('epocaSiembra', mo || m[1], m[0]); }
  if ((m = cosechaPat.exec(orig))) { const mo = monthsIn(m[1]); take('epocaCosecha', mo || m[1], m[0]); }
  if (!fields.epocaCosecha && (m = /cosecha(?:[n]?|\s+en)?\s+(?:en\s+)?(invierno|primavera|verano|oto[nñ]o)/i.exec(orig)))
    take('epocaCosecha', m[1], m[0]);
  if (!fields.epocaSiembra && (m = /siembra(?:[n]?|\s+en)?\s+(?:en\s+)?(invierno|primavera|verano|oto[nñ]o)/i.exec(orig)))
    take('epocaSiembra', m[1], m[0]);

  if ((m = /piel(?:\s+de)?(?:\s+color)?(?:\s+es)?(?:\s+de)?\s+([^,.;]+?)(?=\s*(?:,|;|\.|$|\s+y\s+carne|\s+carne\b|\s+pulpa\b|\s+forma\b|\s+ciclo\b))/i.exec(orig))
    || (m = /color(?:\s+de)?(?:\s+la)?\s+piel(?:\s*:)?\s*([^,.;]+)/i.exec(orig)))
    take('colorPiel', m[1], m[0]);

  if ((m = /(?:carne|pulpa)(?:\s+o\s+pulpa)?(?:\s+de)?(?:\s+color)?(?:\s+es)?(?:\s+de)?\s+([^,.;]+?)(?=\s*(?:,|;|\.|$|\s+forma\b|\s+ciclo\b|\s+sabor\b|\s+piel\b))/i.exec(orig))
    || (m = /color(?:\s+de)?(?:\s+la)?\s+(?:carne|pulpa)(?:\s*:)?\s*([^,.;]+)/i.exec(orig)))
    take('colorCarne', m[1], m[0]);

  if ((m = /forma(?:\s+y\s+tama[nñ]o)?(?:\s+es)?(?:\s+de)?\s+([^,.;]+?)(?=\s*(?:,|;|\.|$|\s+ciclo\b|\s+se\s+siembra|\s+sabor\b|\s+piel\b))/i.exec(orig))
    || (m = /\b((?:forma\s+)?(?:redonda|ovalada|alargada|irregular|acostillada|aplanada|acorazonada|oblonga|redondo|oval)(?:\s+e?\s*irregular)?)\b/i.exec(orig)))
    take('forma', m[1].replace(/^forma\s+/i, ''), m[0]);

  if ((m = /(?:ideal\s+para|sirve\s+para|uso(?:\s+en)?(?:\s*:)?)\s+([^,.;]+)/i.exec(orig)))
    take('uso', m[1], m[0]);
  else {
    const usos = []; let u; const re = new RegExp(USO_WORDS.source, 'gi');
    while ((u = re.exec(orig))) { const w = u[0].toLowerCase(); if (!usos.includes(w)) usos.push(w); }
    if (usos.length) take('uso', usos.join(', '), usos.join(' '));
  }

  if ((m = /sabor(?:\s+es)?(?:\s+de)?(?:\s*:)?\s+([^,.;]+)/i.exec(orig)))
    take('sabor', m[1], m[0]);

  const aPrep = '(?:l|\\s+la|\\s+el|\\s+los|\\s+las)?';
  if ((m = new RegExp('resistentes?\\s+a' + aPrep + '\\s+([^,.;]+)', 'i').exec(orig))
    || (m = new RegExp('tolerantes?\\s+a' + aPrep + '\\s+([^,.;]+)', 'i').exec(orig))
    || (m = new RegExp('sensibles?\\s+a' + aPrep + '\\s+([^,.;]+)', 'i').exec(orig))
    || (m = /resistencia(?:\s+a)?(?:\s*:)?\s+([^,.;]+)/i.exec(orig)))
    take('resistencia', (/^resist|^toler|^sensib/i.test(m[0]) ? m[0] : 'resistente a ' + m[1]), m[0]);

  if ((m = /producci[oó]n\s*(?::\s*)?(alta|media|baja|buena|escasa|regular|muy\s+alta)/i.exec(orig))
    || (m = /(alta|media|baja|buena|escasa)\s+producci[oó]n/i.exec(orig)))
    take('produccion', /producci/i.test(m[1]) ? m[0] : m[1], m[0]);
  const kg = /(\d+(?:[.,]\d+)?)\s*kg(?:\s*(?:por|\/)\s*(?:planta|mata|m2|m²|hect[aá]rea|ha))?/i.exec(orig)
    || /unos?\s+(\d+(?:[.,]\d+)?)\s*kg(?:\s+por\s+planta)?/i.exec(orig);
  if (kg) {
    const unit = /planta|mata/i.test(kg[0]) ? ' kg/planta' : /m2|m²/i.test(kg[0]) ? ' kg/m²' : /ha|hect/i.test(kg[0]) ? ' kg/ha' : ' kg';
    const v = kg[1].replace('.', ',') + unit;
    if (fields.produccion && !/kg/i.test(fields.produccion)) { fields.produccion += ', ' + v; used.push(kg[0]); }
    else take('produccion', v, kg[0]);
  }

  if ((m = /semillas?\s+(?:de|del|de\s+la)\s+([^,.;]+)/i.exec(orig))
    || (m = /proveedor(?:\s*:)?\s+([^,.;]+)/i.exec(orig))
    || (m = /origen(?:\s*:)?\s+([^,.;]+)/i.exec(orig))
    || (m = /viveros?\s+([^,.;]+)/i.exec(orig))
    || (m = /procedentes?\s+de\s+([^,.;]+)/i.exec(orig))
    || (m = /comprad[oa]s?\s+(?:en|a|de)\s+([^,.;]+)/i.exec(orig)))
    take('origen', m[0], m[0]);

  const first = orig.split(/[,.]/)[0].trim();
  const hasTrait = Object.keys(fields).some(k => k !== 'notes' && k !== 'name');
  if (hasTrait && first && first.split(/\s+/).length <= 4 && !/piel|carne|pulpa|forma|ciclo|siembra|cosecha|sabor|resistente|producc|semilla|proveedor/i.test(first)) {
    const name = first.replace(/^(papa|patata|tomate|aguacate|mango|platanera|pl[aá]tano|vid|lechuga|cebolla|pimiento|calabac[ií]n)\s+/i, '');
    take('name', name || first, first);
  }

  let rest = orig;
  used.slice().sort((a, b) => b.length - a.length).forEach(u => { rest = rest.replace(u, ' , '); });
  rest = rest.replace(/(^|,)\s*(papa|patata|tomate|aguacate|mango)\s*(,|$)/ig, '$1$3')
    .replace(/[,;]{2,}/g, ',').replace(/\s+/g, ' ').replace(/^[,\s]+|[,\s]+$/g, '').trim();
  const STOP = /^(el|la|los|las|de|del|un|una|unos|unas|y|e|o|en|para|por|con|se|a|al|su|sus)$/i;
  const content = rest.split(/\s+/).filter(w => w && !STOP.test(w.replace(/[.,;]/g, '')) && w.replace(/[.,;]/g, '').length >= 3);
  if (content.length) fields.notes = tidy(rest);
  return { fields, used };
}

function traitLabel(k) {
  if (k === 'name') return 'Nombre de la variedad';
  if (k === 'notes') return 'Notas';
  const t = TRAITS.find(x => x.k === k);
  return t ? t.l : k;
}
function applyTraitFill(root, parsed, overwrite) {
  const map = { name: root.querySelector('#vrName'), notes: root.querySelector('#vrNotes') };
  TRAITS.forEach(t => { map[t.k] = root.querySelector('#vr_' + t.k); });
  root.querySelectorAll('.just-filled').forEach(el => el.classList.remove('just-filled'));
  const filled = [], skipped = [];
  Object.entries(parsed.fields || {}).forEach(([k, val]) => {
    const el = map[k]; if (!el) return;
    const v = k === 'name' ? vcap(val) : String(val);
    const cur = el.value.trim();
    if (cur && cur !== v && !overwrite) { skipped.push({ k, el, v, cur }); return; }
    el.value = v; el.classList.add('just-filled'); filled.push(k);
  });
  return { filled, skipped };
}
function wireTraitFill(b) {
  const warn = b.querySelector('#vrFillWarn');
  const run = async (overwrite) => {
    const text = b.querySelector('#vrPaste').value;
    const parsed = parseTraitText(text);
    if (!Object.keys(parsed.fields).length) return toast('No reconocí rasgos en ese texto. Prueba a mencionar piel, carne, ciclo, siembra, uso…');
    const r = applyTraitFill(b, parsed, overwrite);
    const first = b.querySelector('.just-filled'); if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (r.skipped.length) {
      warn.hidden = false;
      warn.querySelector('#vrFillSkip').textContent = r.skipped.map(s => traitLabel(s.k)).join(', ');
      warn.querySelector('#vrFillOver').onclick = () => run(true);
    } else warn.hidden = true;
    if (r.filled.length) toast('Campos rellenados. Revísalos (van marcados en verde) y guarda.');
    else if (r.skipped.length) toast('Todos esos campos ya tenían datos. Puedes sustituirlos si quieres.');
  };
  b.querySelector('#vrFill').onclick = () => run(false);
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic = b.querySelector('#vrMic');
  if (SR && mic) {
    mic.hidden = false;
    let rec = null, listening = false;
    mic.onclick = () => {
      if (listening && rec) { try { rec.stop(); } catch (e) {} return; }
      rec = new SR(); rec.lang = 'es-ES'; rec.interimResults = true; rec.continuous = true;
      const ta = b.querySelector('#vrPaste'); const base = ta.value.trim();
      rec.onresult = ev => {
        let out = ''; for (let i = 0; i < ev.results.length; i++) out += ev.results[i][0].transcript;
        ta.value = (base ? base + ' ' : '') + out.trim();
      };
      rec.onend = () => { listening = false; mic.textContent = '🎤 Dictar'; rec = null; };
      rec.onerror = () => { listening = false; mic.textContent = '🎤 Dictar'; toast('No pude dictar. Prueba el micrófono del teclado del teléfono.'); };
      try { rec.start(); listening = true; mic.textContent = '⏹ Terminar dictado'; }
      catch (e) { toast('El dictado no está disponible. Usa el micrófono del teclado.'); }
    };
  }
}

function varietyForm(v, speciesId) {
  if (!(S.species || []).length) { toast('Primero crea una especie (por ejemplo, Papa)'); return speciesForm(null); }
  const isNew = !v; v = v || { name: '', speciesId: speciesId || S.species[0].id, traits: {}, notes: '' }; const holder = {};
  const invs = (S.invoices || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const b = openSheet(isNew ? 'Nueva variedad' : 'Editar · ' + v.name, `
    <label for="vrSp">Especie / cultivo</label><select id="vrSp">${S.species.slice().sort((a, b) => a.name.localeCompare(b.name, 'es')).map(s => `<option value="${s.id}" ${s.id === v.speciesId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
    <label for="vrName">Nombre de la variedad *</label><input id="vrName" type="text" value="${esc(v.name)}" placeholder="Ej.: Negra" autocomplete="off">
    ${TRAITS.map(t => `<label for="vr_${t.k}">${esc(t.l)}</label><input id="vr_${t.k}" type="${t.num ? 'number' : 'text'}" ${t.num ? 'inputmode="numeric" min="0"' : ''} value="${esc(v.traits[t.k] || '')}" placeholder="${esc(t.ph || '')}" autocomplete="off">`).join('')}
    <label for="vrInv">Factura de compra (opcional)</label><select id="vrInv"><option value="">— Ninguna —</option>${invs.map(i => `<option value="${i.id}" ${i.id === v.invoiceId ? 'selected' : ''}>${esc(i.supplier || 'Sin proveedor')} · ${invDateStr(i.date)} · ${fmtEur(i.amount)}</option>`).join('')}</select>
    <label for="vrNotes">Notas</label><textarea id="vrNotes">${esc(v.notes || '')}</textarea>
    <div class="fill-box">
      <label for="vrPaste">Pegar o escribir descripción</label>
      <textarea id="vrPaste" rows="4" placeholder="Ej.: Piel morada oscura, carne amarilla, forma redonda, ciclo de 120 días, se siembra en enero y febrero, se cosecha en mayo, ideal para guisar, sabor dulce, semilla de Agrocan"></textarea>
      <div class="btn-row">
        <button type="button" class="btn primary" id="vrFill">✨ Rellenar campos</button>
        <button type="button" class="btn" id="vrMic" hidden>🎤 Dictar</button>
      </div>
      <div id="vrFillWarn" class="fill-warn" hidden>No toqué <b id="vrFillSkip"></b> porque ya tenían datos. <button type="button" class="btn" id="vrFillOver">Sustituirlos</button></div>
      <p class="hint">Escribe o pega una descripción y pulsa Rellenar. Revisa los campos marcados en verde antes de guardar. También puedes dictar con el micrófono del teclado del teléfono.</p>
    </div>
    ${photoPickerHTML('vr').replace('<label>Foto</label>', '<label>Foto de referencia</label>')}
    <button class="btn primary block" id="vrSave">💾 Guardar variedad</button>${isNew ? '' : '<button class="btn block" id="vrBack">Volver</button>'}`);
  wirePhotoPicker(b, 'vr', holder, { max: 1600, q: 0.88 });
  wireTraitFill(b);
  if (!isNew && v.photoId) DB.get('photos', v.photoId).then(ph => { if (ph && !holder.photo) { const im = b.querySelector('#vrPrev'); im.src = URL.createObjectURL(ph.blob); im.hidden = false; } });
  if (!isNew) b.querySelector('#vrBack').onclick = () => showVariety(v.id);
  b.querySelector('#vrSave').onclick = async () => {
    const name = b.querySelector('#vrName').value.trim(); if (!name) { b.querySelector('#vrName').focus(); return toast('Escribe el nombre de la variedad'); }
    const spId = b.querySelector('#vrSp').value;
    const dup = (S.varieties || []).find(x => x.speciesId === spId && vnorm(x.name) === vnorm(name) && x.id !== v.id); if (dup) return toast('Esa variedad ya existe en la especie');
    b.querySelector('#vrSave').disabled = true;
    const rec = isNew ? { id: uid(), createdAt: new Date().toISOString() } : v; const oldName = rec.name, oldSp = rec.speciesId;
    rec.speciesId = spId; rec.name = vcap(name); rec.notes = b.querySelector('#vrNotes').value.trim(); rec.invoiceId = b.querySelector('#vrInv').value || null; rec.traits = {};
    TRAITS.forEach(t => { const x = b.querySelector('#vr_' + t.k).value.trim(); if (x) rec.traits[t.k] = x; });
    if (holder.photo) {
      if (rec.photoId) await DB.del('photos', rec.photoId);
      rec.photoId = uid(); await DB.put('photos', { id: rec.photoId, varietyId: rec.id, date: new Date().toISOString(), blob: holder.photo.blob, thumb: holder.photo.thumb, type: 'image/jpeg' });
    }
    await DB.put('varieties', rec); if (isNew) S.varieties.push(rec);
    if (!isNew && (oldName !== rec.name || oldSp !== spId)) for (const p of S.plants.filter(p => p.varietyId === rec.id)) { p.variety = rec.name; p.speciesId = spId; p.name = speciesById(spId).name; await DB.put('plants', p); }
    closeSheet(); renderCatalog(); renderMap(); toast('🌿 Variedad guardada'); if (!isNew) showVariety(rec.id);
  };
}
async function showVariety(id) {
  const v = varietyById(id); if (!v) return; const sp = speciesById(v.speciesId), st = varStats(v);
  const u = v.photoId ? await photoURL(v.photoId) : null, inv = v.invoiceId && (S.invoices || []).find(i => i.id === v.invoiceId);
  const rows = TRAITS.filter(t => v.traits[t.k]).map(t => `<dt>${esc(t.l)}</dt><dd>${esc(v.traits[t.k])}${t.unit && /^\d+$/.test(String(v.traits[t.k])) ? t.unit : ''}</dd>`).join('');
  const b = openSheet(`${sp ? sp.name + ' · ' : ''}${v.name}`, `
    ${u ? `<img class="hero" id="vrImg" src="${u}" alt="">` : `<div class="hero-empty"><span>${(SPECIES_TYPES[sp && sp.type] || {}).i || '🌱'}</span>Sin foto de referencia</div>`}
    <h3>Rasgos</h3>${rows ? `<dl class="kv">${rows}</dl>` : '<p class="hint">Aún no has anotado rasgos. Pulsa Editar para añadir color, ciclo, uso, etc.</p>'}
    ${v.notes ? `<p><b>Notas:</b> ${esc(v.notes)}</p>` : ''}
    ${inv ? `<p><b>Factura:</b> <a href="#" id="vrInvLink">${esc(inv.supplier || 'Sin proveedor')} · ${invDateStr(inv.date)} · ${fmtEur(inv.amount)}</a></p>` : ''}
    <h3>En mi finca</h3>
    <div class="stats"><div class="stat"><div class="l">Plantaciones</div><div class="v">${st.n}</div></div><div class="stat"><div class="l">Plantas</div><div class="v">${st.plants}</div></div>
      <div class="stat"><div class="l">Altura media</div><div class="v">${st.avgCm != null ? fmtCm(st.avgCm) : '—'}</div></div><div class="stat"><div class="l">Superficie</div><div class="v">${st.area ? fmtNum(Math.round(st.area * 10) / 10) + ' m²' : '—'}</div></div></div>
    ${st.plantings.length ? `<div class="list">${st.plantings.sort((a, b) => b.plantedAt.localeCompare(a.plantedAt)).map(p => { const cs = currentSize(p); return `<button class="item" data-pl="${p.id}"><div class="thumb">${p.layout === 'individual' || !p.layout ? '🌱' : '🌾'}</div><div class="meta"><div class="title">${plantQty(p)} planta${plantQty(p) === 1 ? '' : 's'}${p.layout && p.layout !== 'individual' ? ' · ' + esc(LAYOUTS[p.layout].toLowerCase()) : ''}</div><div class="sub">${fmtDate(p.plantedAt)} · ${ageText(p.plantedAt)}</div>${cs ? `<span class="badge">${fmtCm(cs.heightCm)}</span>` : ''}</div></button>`; }).join('')}</div>` : '<p class="hint">Todavía no has plantado esta variedad.</p>'}
    <p class="hint">Cosechas por variedad: próximamente.</p>
    <div class="btn-row"><button class="btn" id="vrEdit">✏️ Editar</button>${varietiesOf(v.speciesId).length >= 2 ? '<button class="btn" id="vrCmp">⚖️ Comparar</button>' : ''}<button class="btn danger" id="vrDel">🗑️ Borrar</button></div>`);
  if (u) b.querySelector('#vrImg').onclick = () => viewFull(v.photoId);
  b.querySelector('#vrEdit').onclick = () => varietyForm(v);
  const c = b.querySelector('#vrCmp'); if (c) c.onclick = () => compareVarieties(v.speciesId);
  b.querySelector('#vrDel').onclick = async () => { if (await confirmBox(`¿Borrar la variedad «${esc(v.name)}»? Las plantaciones se mantienen (sin vincular).`, 'Borrar', true)) removeVariety(v); else showVariety(v.id); };
  b.querySelectorAll('[data-pl]').forEach(x => x.onclick = () => showPlant(x.dataset.pl));
  const l = b.querySelector('#vrInvLink'); if (l) l.onclick = e => { e.preventDefault(); showInvoice(inv.id); };
}

// ---------- Comparador de variedades de una especie ----------
async function compareVarieties(spId, onlyDiff) {
  const sp = speciesById(spId), vs = varietiesOf(spId); if (!sp || vs.length < 2) return toast('Necesitas al menos dos variedades para comparar');
  const stats = vs.map(varStats); const thumbs = []; for (const v of vs) thumbs.push(v.photoId ? await photoURL(v.photoId, true) : null);
  const rows = [];
  for (const t of TRAITS) {
    const vals = vs.map(v => v.traits[t.k] || ''); const filled = vals.filter(Boolean); if (!filled.length) continue;
    const distinct = new Set(vals.map(x => vnorm(x))); const diff = distinct.size > 1;
    if (onlyDiff && !diff) continue;
    rows.push(`<tr class="${diff ? 'diff' : 'same'}"><th>${esc(t.l)}</th>${vals.map(x => `<td>${x ? esc(x) + (t.unit && /^\d+$/.test(x) ? t.unit : '') : '<span class="nil">—</span>'}</td>`).join('')}</tr>`);
  }
  const ext = [['Plantaciones', stats.map(s => s.n)], ['Plantas', stats.map(s => s.plants)], ['Altura media', stats.map(s => s.avgCm != null ? fmtCm(s.avgCm) : '—')]];
  const extRows = ext.map(([l, a]) => { const diff = new Set(a.map(String)).size > 1; return (onlyDiff && !diff) ? '' : `<tr class="${diff ? 'diff' : 'same'}"><th>${l}</th>${a.map(x => `<td>${x}</td>`).join('')}</tr>`; }).join('');
  const notes = vs.some(v => v.notes) ? `<tr><th>Notas</th>${vs.map(v => `<td>${esc(v.notes || '') || '<span class="nil">—</span>'}</td>`).join('')}</tr>` : '';
  const b = openSheet('Comparar · ' + sp.name, `
    <label class="chk"><input type="checkbox" id="cmpDiff" ${onlyDiff ? 'checked' : ''}> Mostrar solo las diferencias</label>
    <p class="hint"><span class="legend diff"></span> distinto entre variedades · <span class="legend same"></span> igual en todas</p>
    <div class="cmp-wrap"><table class="cmp"><thead><tr><th></th>${vs.map((v, i) => `<th class="vh" data-v="${v.id}">${thumbs[i] ? `<img src="${thumbs[i]}" alt="">` : `<div class="ph">${(SPECIES_TYPES[sp.type] || {}).i}</div>`}<div>${esc(v.name)}</div></th>`).join('')}</tr></thead>
    <tbody>${rows.join('')}${extRows}${notes}</tbody></table></div>
    ${rows.length ? '' : '<p class="hint">No hay rasgos distintos que mostrar. Rellena los rasgos de cada variedad (color, ciclo, uso…) para compararlas.</p>'}
    <button class="btn block" id="cmpClose">Cerrar</button>`);
  b.querySelector('#cmpDiff').onchange = e => compareVarieties(spId, e.target.checked);
  b.querySelector('#cmpClose').onclick = closeSheet;
  b.querySelectorAll('.vh').forEach(h => h.onclick = () => showVariety(h.dataset.v));
}
