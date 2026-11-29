/**
 * entorno.js — Información del entorno para el usuario
 * Clima (Open-Meteo, sin clave) y cierres u obras en la ruta (OpenStreetMap / Overpass).
 */
'use strict';

const Entorno = (() => {

  const CODIGOS = {
    0: 'cielo despejado', 1: 'cielo mayormente despejado', 2: 'parcialmente nublado', 3: 'nublado',
    45: 'neblina', 48: 'neblina con escarcha', 51: 'llovizna ligera', 53: 'llovizna', 55: 'llovizna intensa',
    61: 'lluvia ligera', 63: 'lluvia', 65: 'lluvia intensa', 66: 'lluvia helada', 67: 'lluvia helada intensa',
    71: 'nevada ligera', 73: 'nevada', 75: 'nevada intensa', 80: 'chubascos ligeros', 81: 'chubascos',
    82: 'chubascos fuertes', 95: 'tormenta eléctrica', 96: 'tormenta con granizo', 99: 'tormenta fuerte con granizo',
  };

  /** Devuelve un texto hablado con el clima actual y el de las próximas horas */
  async function clima(lat, lng) {
    try {
      const base = { latitude: lat.toFixed(4), longitude: lng.toFixed(4), timezone: 'auto',
        current: 'temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m' };
      // si la consulta completa falla (el servicio a veces responde 500), se reintenta sin pronóstico
      let r = await fetch('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({ ...base,
        hourly: 'precipitation_probability', forecast_days: '1' }), { signal: AbortSignal.timeout(8000) });
      if (!r.ok) r = await fetch('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams(base), { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      const c = d.current;
      const h = new Date().getHours();
      const prob = Math.max(0, ...((d.hourly?.precipitation_probability || []).slice(h, h + 3)));
      let t = variar('Te cuento: ', 'Mira, ', '') + `afuera hay ${Math.round(c.temperature_2m)} grados y está ${CODIGOS[c.weather_code] || 'variable'}`;
      if (Math.abs(c.apparent_temperature - c.temperature_2m) >= 3) t += `; la sensación es de ${Math.round(c.apparent_temperature)} grados`;
      t += c.wind_speed_10m >= 25 ? '. Hay bastante viento, ten cuidado.' : '.';
      t += prob >= 30 ? ` Hay un ${prob} por ciento de probabilidad de lluvia en las próximas horas.` : ' No se espera lluvia en las próximas horas.';
      if (c.precipitation > 0 || prob >= 60) t += ' Lleva paraguas y pisa con cuidado, que las aceras pueden estar resbalosas.';
      else if (c.temperature_2m >= 27) t += ' Hace calor: lleva agua y busca la sombra.';
      else if (c.temperature_2m <= 8) t += ' Hace frío: abrígate. Si usas guantes, la vibración del bastón puede sentirse menos.';
      return t;
    } catch (e) {
      LOG.warn('Clima no disponible:', e.message);
      return 'Perdona, ahora no logro consultar el clima. Probemos en un ratito.';
    }
  }

  const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

  /** Busca obras, vías cerradas y barreras a lo largo de la ruta (puntos [lat, lng]) */
  async function cierres(puntos) {
    if (!puntos?.length) return 'No hay una ruta activa para revisar.';
    // muestrear la ruta y buscar en un radio de 30 m alrededor de cada punto
    const paso = Math.max(1, Math.floor(puntos.length / 40));
    const muestras = puntos.filter((_, i) => i % paso === 0).map(([la, lo]) => `${la.toFixed(5)},${lo.toFixed(5)}`).join(',');
    const q = `[out:json][timeout:12];(` +
      `way(around:30,${muestras})["highway"="construction"];` +
      `way(around:30,${muestras})["construction"];` +
      `way(around:30,${muestras})["access"~"^(no|private)$"]["highway"];` +
      `node(around:30,${muestras})["barrier"~"^(gate|lift_gate|block|bollard)$"];` +
      `);out tags 40;`;
    for (const url of OVERPASS) {
      try {
        const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(14000) });
        if (!r.ok) continue;
        const els = (await r.json()).elements || [];
        const obras  = els.filter(e => e.tags?.highway === 'construction' || e.tags?.construction).length;
        const cerr   = els.filter(e => /^(no|private)$/.test(e.tags?.access || '')).length;
        const barr   = els.filter(e => e.tags?.barrier).length;
        if (!obras && !cerr && !barr) return variar('Buenas noticias: en el mapa no figuran obras ni calles cerradas en tu camino.', 'Revisé tu ruta y no aparecen obras ni cierres. Vamos tranquilos.');
        const p = [];
        if (obras) p.push(`${obras} tramo${obras > 1 ? 's' : ''} en obras`);
        if (cerr)  p.push(`${cerr} calle${cerr > 1 ? 's' : ''} con acceso restringido`);
        if (barr)  p.push(`${barr} barrera${barr > 1 ? 's' : ''} o tranquera${barr > 1 ? 's' : ''}`);
        return `Ojo: en tu camino figuran ${p.join(', ')}. Si prefieres evitarlos, dime cambia de ruta y buscamos otro.`;
      } catch (_) { /* probar el siguiente servidor */ }
    }
    return 'No pude revisar los cierres en este momento.';
  }

  return { clima, cierres };
})();
