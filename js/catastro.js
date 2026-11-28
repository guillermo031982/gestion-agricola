// Consultas a los servicios públicos del Catastro (todos permiten CORS, no hace falta proxy)
const Catastro = (() => {
  const BASE = 'https://ovc.catastro.meh.es';
  const URL_DNPRC = BASE + '/OVCServWeb/OVCWcfCallejero/COVCCallejero.svc/json/Consulta_DNPRC?RefCat=';
  const URL_CPMRC = BASE + '/OVCServWeb/OVCWcfCallejero/COVCCoordenadas.svc/json/Consulta_CPMRC?SRS=EPSG:4326&RefCat=';
  const URL_WFS = BASE + '/INSPIRE/wfsCP.aspx?service=wfs&version=2.0.0&request=GetFeature&STOREDQUERIE_ID=GetParcel&srsname=EPSG::4326&refcat=';

  function normalize(rc) { return (rc || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); }
  function valid(rc) { return rc.length === 14 || rc.length === 20 || rc.length === 18; }

  async function fetchT(url, ms = 25000) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
      if (!r.ok) throw new Error('El Catastro respondió con error ' + r.status);
      return r;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('El Catastro no responde (tiempo agotado).');
      if (!navigator.onLine) throw new Error('Sin conexión a Internet.');
      throw e;
    } finally { clearTimeout(t); }
  }

  async function datos(rc) {
    const r = await fetchT(URL_DNPRC + rc);
    const j = (await r.json()).consulta_dnprcResult || {};
    if (j.lerr) {
      const e = [].concat(j.lerr.err || j.lerr)[0];
      throw new Error((e && e.des) || 'Referencia catastral no encontrada.');
    }
    const out = { refcat: rc };
    if (j.bico) {
      const bi = j.bico.bi || {}, finca = j.bico.finca || {};
      const r1 = bi.idbi && bi.idbi.rc;
      if (r1) out.refcat = (r1.pc1 || '') + (r1.pc2 || '') + (r1.car || '') + (r1.cc1 || '') + (r1.cc2 || '');
      out.clase = bi.idbi && bi.idbi.cn === 'RU' ? 'Rústica' : bi.idbi && bi.idbi.cn === 'UR' ? 'Urbana' : (bi.idbi && bi.idbi.cn) || '';
      out.direccion = bi.ldt || finca.ldt || '';
      out.municipio = bi.dt && bi.dt.nm; out.provincia = bi.dt && bi.dt.np;
      const lr = bi.dt && bi.dt.locs && bi.dt.locs.lors && bi.dt.locs.lors.lorus;
      if (lr) { out.poligono = lr.cpp && lr.cpp.cpo; out.parcela = lr.cpp && lr.cpp.cpa; out.paraje = lr.npa; }
      out.uso = bi.debi && bi.debi.luso;
      out.superficieConstruida = bi.debi && bi.debi.sfc ? Number(bi.debi.sfc) : null;
      out.superficie = finca.dff && finca.dff.ss ? Number(finca.dff.ss) : null;
      out.cultivos = [].concat(j.bico.lspr || []).map(s => ({
        sub: s.cspr, cultivo: s.dspr && s.dspr.dcc, intensidad: s.dspr && s.dspr.ip, superficie: s.dspr && Number(s.dspr.ssp),
      }));
      out.mapaCatastro = finca.infgraf && finca.infgraf.igraf;
    } else if (j.lrcdnp) {
      const list = [].concat(j.lrcdnp.rcdnp || []);
      out.inmuebles = list.length;
      const f = list[0];
      if (f && f.dt) { out.municipio = f.dt.nm; out.provincia = f.dt.np; }
      out.direccion = f && f.dt ? `${f.dt.nm || ''} (${f.dt.np || ''})` : '';
    }
    return out;
  }

  async function centro(rc14) {
    try {
      const r = await fetchT(URL_CPMRC + rc14);
      const j = (await r.json()).Consulta_CPMRCResult || {};
      const c = j.coordenadas && [].concat(j.coordenadas.coord)[0];
      if (c && c.geo) return { lat: Number(c.geo.ycen), lng: Number(c.geo.xcen), ldt: c.ldt };
    } catch (e) { console.warn('CPMRC', e); }
    return null;
  }

  async function contorno(rc14) {
    const r = await fetchT(URL_WFS + rc14, 30000);
    const buf = await r.arrayBuffer();
    const txt = new TextDecoder('iso-8859-1').decode(buf);
    const xml = new DOMParser().parseFromString(txt, 'application/xml');
    const NS_GML = 'http://www.opengis.net/gml/3.2';
    const ex = xml.getElementsByTagName('ExceptionText')[0];
    if (ex) throw new Error('Contorno no disponible: ' + ex.textContent);
    const polys = [];
    const patches = xml.getElementsByTagNameNS(NS_GML, 'PolygonPatch');
    const parseRing = el => {
      const pl = el.getElementsByTagNameNS(NS_GML, 'posList')[0]; if (!pl) return null;
      const n = pl.textContent.trim().split(/\s+/).map(Number); const ring = [];
      for (let i = 0; i + 1 < n.length; i += 2) ring.push([n[i], n[i + 1]]); // EPSG::4326 => lat, lon
      return ring;
    };
    for (const p of patches) {
      const ext = p.getElementsByTagNameNS(NS_GML, 'exterior')[0];
      const rings = [];
      if (ext) { const r0 = parseRing(ext); if (r0) rings.push(r0); }
      for (const it of p.getElementsByTagNameNS(NS_GML, 'interior')) { const ri = parseRing(it); if (ri) rings.push(ri); }
      if (rings.length) polys.push(rings);
    }
    const av = xml.getElementsByTagNameNS('http://inspire.ec.europa.eu/schemas/cp/4.0', 'areaValue')[0];
    return { polygons: polys, area: av ? Number(av.textContent) : null };
  }

  async function consultar(input) {
    const rc = normalize(input);
    if (!valid(rc)) throw new Error('La referencia catastral debe tener 14 o 20 caracteres (letras y números).');
    const rc14 = rc.slice(0, 14);
    const [d, c, g] = await Promise.allSettled([datos(rc), centro(rc14), contorno(rc14)]);
    if (d.status === 'rejected' && g.status === 'rejected') throw d.reason;
    const info = d.status === 'fulfilled' ? d.value : { refcat: rc };
    const geo = g.status === 'fulfilled' ? g.value : { polygons: [], area: null };
    const center = c.status === 'fulfilled' ? c.value : null;
    if (!info.superficie && geo.area) info.superficie = geo.area;
    let centroid = center && { lat: center.lat, lng: center.lng };
    if (!centroid && geo.polygons.length) {
      const ring = geo.polygons[0][0]; let la = 0, lo = 0; ring.forEach(([a, b]) => { la += a; lo += b; });
      centroid = { lat: la / ring.length, lng: lo / ring.length };
    }
    if (!info.direccion && center) info.direccion = center.ldt;
    return { ...info, refcat14: rc14, polygons: geo.polygons, areaGrafica: geo.area, centroid,
      avisos: [d, c, g].filter(x => x.status === 'rejected').map(x => x.reason.message) };
  }
  return { consultar, normalize };
})();
