// Utilidades GPS y geométricas
const Geo = {
  distance(a, b) { // metros (haversine)
    const R = 6371008.8, toR = Math.PI / 180;
    const dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(s));
  },
  bearing(a, b) { // grados desde el norte
    const toR = Math.PI / 180;
    const y = Math.sin((b.lng - a.lng) * toR) * Math.cos(b.lat * toR);
    const x = Math.cos(a.lat * toR) * Math.sin(b.lat * toR) - Math.sin(a.lat * toR) * Math.cos(b.lat * toR) * Math.cos((b.lng - a.lng) * toR);
    return (Math.atan2(y, x) / toR + 360) % 360;
  },
  cardinal(deg) { return ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(deg / 45) % 8]; },
  fmtDist(m) { return m < 1000 ? `${m.toFixed(m < 10 ? 1 : 0)} m` : `${(m / 1000).toFixed(2)} km`; },
  // Área geodésica aproximada de anillos [[lat,lng],...] en m²
  ringArea(ring) {
    const R = 6378137, toR = Math.PI / 180; let area = 0;
    for (let i = 0; i < ring.length; i++) {
      const [la1, lo1] = ring[i], [la2, lo2] = ring[(i + 1) % ring.length];
      area += (lo2 - lo1) * toR * (2 + Math.sin(la1 * toR) + Math.sin(la2 * toR));
    }
    return Math.abs(area * R * R / 2);
  },
  pointInRing(pt, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [yi, xi] = ring[i], [yj, xj] = ring[j];
      if (((yi > pt.lat) !== (yj > pt.lat)) && (pt.lng < (xj - xi) * (pt.lat - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  },
  // Lectura GPS precisa: escucha hasta `timeout` ms y devuelve la mejor; termina antes si alcanza `target` m.
  bestFix({ target = 5, timeout = 20000, onUpdate } = {}) {
    return new Promise((resolve, reject) => {
      if (!('geolocation' in navigator)) return reject(new Error('Este dispositivo no tiene GPS disponible.'));
      let best = null, done = false;
      const finish = (err) => {
        if (done) return; done = true; navigator.geolocation.clearWatch(id); clearTimeout(t);
        if (best) resolve(best); else reject(err || new Error('No se pudo obtener la posición GPS.'));
      };
      const id = navigator.geolocation.watchPosition(pos => {
        const fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy, alt: pos.coords.altitude, time: pos.timestamp };
        if (!best || fix.acc < best.acc) best = fix;
        onUpdate && onUpdate(fix, best);
        if (best.acc <= target) finish();
      }, err => {
        const msg = err.code === 1 ? 'Permiso de ubicación denegado. Actívalo en los ajustes del navegador.' :
          err.code === 2 ? 'Posición no disponible. Sal al exterior y activa el GPS.' : 'El GPS tardó demasiado.';
        if (!best) finish(new Error(msg));
      }, { enableHighAccuracy: true, maximumAge: 0, timeout });
      const t = setTimeout(() => finish(new Error('No se obtuvo señal GPS en el tiempo previsto.')), timeout);
    });
  },
};
