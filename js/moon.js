// Fase lunar calculada localmente con SunCalc (sin conexión)
const Moon = {
  info(date) {
    const d = new Date(date);
    const ill = SunCalc.getMoonIllumination(d);
    const phase = ill.phase; // 0 nueva, 0.25 cuarto creciente, 0.5 llena, 0.75 cuarto menguante
    const pct = Math.round(ill.fraction * 100);
    const waxing = phase < 0.5;
    let name, icon;
    if (phase < 0.0339 || phase > 0.9661) { name = 'Luna nueva'; icon = '🌑'; }
    else if (phase < 0.2161) { name = 'Luna creciente'; icon = '🌒'; }
    else if (phase < 0.2839) { name = 'Cuarto creciente'; icon = '🌓'; }
    else if (phase < 0.4661) { name = 'Gibosa creciente'; icon = '🌔'; }
    else if (phase < 0.5339) { name = 'Luna llena'; icon = '🌕'; }
    else if (phase < 0.7161) { name = 'Gibosa menguante'; icon = '🌖'; }
    else if (phase < 0.7839) { name = 'Cuarto menguante'; icon = '🌗'; }
    else { name = 'Luna menguante'; icon = '🌘'; }
    const age = phase * 29.530588853; // días desde luna nueva
    return { name, icon, pct, waxing, trend: waxing ? 'creciendo' : 'menguando', age: Math.round(age * 10) / 10, phase };
  },
};
