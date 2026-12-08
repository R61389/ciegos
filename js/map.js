/**
 * map.js — Motor de mapa Leaflet VozUrbana
 * OpenStreetMap + OSRM routing + marcadores
 */

'use strict';

const MapEngine = (() => {

  // ─── Estado ───────────────────────────────────
  let _map       = null;
  let _route     = null;
  let _userMk    = null;
  let _destMk    = null;
  let _onRoute   = null;   // callback cuando ruta calculada
  let _onError   = null;   // callback en error de ruta

  // ─── Crear marcador SVG personalizado ─────────
  function _userIcon() {
    return L.divIcon({
      className: '',
      html: `<div style="
        width:16px;height:16px;border-radius:50%;
        background:#00ff88;
        box-shadow:0 0 0 5px rgba(0,255,136,.25),
                   0 0 0 10px rgba(0,255,136,.1),
                   0 0 20px rgba(0,255,136,.7);
      "></div>`,
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });
  }

  function _destIcon() {
    return L.divIcon({
      className: '',
      html: `<div style="
        width:20px;height:20px;
        border-radius:50% 50% 50% 0;
        background:#ffd060;
        transform:rotate(-45deg);
        box-shadow:0 0 16px rgba(255,200,60,.9);
      "></div>`,
      iconSize: [20, 20],
      iconAnchor: [10, 20],
    });
  }

  // ─── Inicializar mapa ─────────────────────────
  function init(containerId, lat, lng) {
    if (_map) return; // ya inicializado

    _map = L.map(containerId, {
      zoomControl:        false,
      attributionControl: false,
    }).setView([lat, lng], 17);

    // Tiles oscuros JARVIS (CartoDB Dark Matter — gratis)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom:     19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(_map);

    // Marcador usuario
    _userMk = L.marker([lat, lng], {
      icon:          _userIcon(),
      zIndexOffset:  1000,
    }).addTo(_map);

    LOG.info(`Mapa inicializado en ${lat.toFixed(4)}, ${lng.toFixed(4)}`);
  }

  // ─── Calcular y mostrar ruta (con alternativas) ─────────────
  let _routes  = [];   // rutas normalizadas: {points, steps, distance, duration}
  let _altIdx  = 0;
  let _destKey = '';

  async function calcRoute(destLat, destLng, callbacks, altIdx = 0) {
    if (!_map) { LOG.warn('Mapa no inicializado'); return; }
    _onRoute = callbacks?.onRoute || _onRoute;
    _onError = callbacks?.onError || _onError;

    // Siempre se recalculan desde la posición actual; nextRoute() reutiliza las alternativas
    const mapsKey = localStorage.getItem('maps_key');
    _routes = (mapsKey && await _routesGoogle(destLat, destLng, mapsKey)) || await _routesOSRM(destLat, destLng) || [];
    _destKey = `${destLat},${destLng}`;
    if (!_routes.length) { if (_onError) _onError(new Error('sin ruta')); return; }
    _altIdx = altIdx % _routes.length;
    _drawRoute(_routes[_altIdx], destLat, destLng);
  }

  /** Cambia a otra ruta. Si el servidor no dio alternativas, fabrica una pasando por
   *  calles paralelas (punto intermedio desplazado a un lado). Devuelve false si no hay. */
  async function nextRoute() {
    const [lat, lng] = _destKey.split(',').map(Number);
    if (!_destKey) return false;
    if (_altIdx + 1 < _routes.length) {
      _altIdx++; _drawRoute(_routes[_altIdx], lat, lng); return true;
    }
    const nueva = await _rutaPorOtroLado(lat, lng);
    if (nueva) {
      _routes.push(nueva); _altIdx = _routes.length - 1;
      _drawRoute(nueva, lat, lng); return true;
    }
    if (_routes.length > 1) { _altIdx = 0; _drawRoute(_routes[0], lat, lng); return true; }
    return false;
  }

  async function _rutaPorOtroLado(destLat, destLng) {
    const oLat = AppState.lat, oLng = AppState.lng;
    const mLat = (oLat + destLat) / 2, mLng = (oLng + destLng) / 2;
    const kx = 111320 * Math.cos(oLat * Math.PI / 180), ky = 110540;          // metros por grado
    const dx = (destLng - oLng) * kx, dy = (destLat - oLat) * ky;
    const largo = Math.hypot(dx, dy) || 1;
    const px = -dy / largo, py = dx / largo;                                     // perpendicular unitaria
    const base = Math.min(..._routes.map(r => r.distance));
    const desp = [0.25, 0.4, 0.6].map(f => Math.max(150, Math.min(700, largo * f)));
    for (const d of desp) for (const lado of [1, -1]) {
      const via = { lat: mLat + (py * d * lado) / ky, lng: mLng + (px * d * lado) / kx };
      const rs = await _routesOSRM(destLat, destLng, via);
      const r = rs && rs[0];
      if (!r || r.distance > base * 1.7) continue;
      if (_routes.every(otra => _solape(r.points, otra.points) < 0.6)) { LOG.info(`Ruta alternativa por punto intermedio (${Math.round(d)} m)`); return r; }
    }
    return null;
  }

  // Fracción de puntos de A que pasan a menos de 25 m de la ruta B
  function _solape(a, b) {
    const k = 111320, cerca = ([la, ln]) => b.some(([lb, nb]) => Math.hypot((la - lb) * k, (ln - nb) * k * Math.cos(la * Math.PI / 180)) < 25);
    const muestra = a.filter((_, i) => i % 3 === 0);
    return muestra.filter(cerca).length / (muestra.length || 1);
  }

  function routeCount() { return _routes.length; }
  function currentRoutePoints() { return _routes[_altIdx]?.points || []; }

  function _drawRoute(rt, destLat, destLng) {
    _clearRoute();
    _destMk = L.marker([destLat, destLng], { icon: _destIcon() }).addTo(_map);
    const poly   = L.polyline(rt.points, { color: 'rgba(0,150,255,0.85)', weight: 5, dashArray: '14 7' }).addTo(_map);
    const polyBg = L.polyline(rt.points, { color: 'rgba(0,150,255,0.15)', weight: 22 }).addTo(_map);
    _map.fitBounds(poly.getBounds(), { padding: [40, 40] });
    _route = { remove: () => { poly.remove(); polyBg.remove(); } };

    const realSec = Navigation.calcRealTime(rt.distance);
    const useSec  = Math.max(rt.duration, realSec);
    AppState.steps    = rt.steps;
    AppState.stepIdx  = 0;
    AppState.totalSec = useSec;
    AppState.remSec   = useSec;
    if (_onRoute) _onRoute({ summary: { totalDistance: rt.distance, totalTime: useSec }, index: _altIdx, total: _routes.length }, useSec);
  }

  // ─── Rutas con Google Directions ──────────────
  async function _routesGoogle(destLat, destLng, key) {
    try {
      const params = new URLSearchParams({
        origin: `${AppState.lat},${AppState.lng}`, destination: `${destLat},${destLng}`,
        mode: 'walking', language: 'es', alternatives: 'true', key,
      });
      const data = await (await fetch(`https://maps.googleapis.com/maps/api/directions/json?${params}`)).json();
      if (data.status !== 'OK' || !data.routes?.length) return null;
      return data.routes.map(r => {
        const leg = r.legs[0];
        const steps = leg.steps.map(s => ({
          type: s.maneuver || 'continue', modifier: s.maneuver || '',
          road: s.html_instructions.replace(/<[^>]+>/g, ''), instruction: s.html_instructions.replace(/<[^>]+>/g, ''),
          distance: s.distance.value, duration: s.duration.value,
          waypoint: { lat: s.start_location.lat, lng: s.start_location.lng },
        }));
        steps.push({ type: 'DestinationReached', distance: 0, waypoint: { lat: leg.end_location.lat, lng: leg.end_location.lng } });
        return { points: _decodePolyline(r.overview_polyline.points), steps, distance: leg.distance.value, duration: leg.duration.value };
      });
    } catch (e) { LOG.warn('Error Google Directions:', e.message); return null; }
  }

  // ─── Rutas con OSRM, perfil peatonal real (el servidor demo solo tiene autos) ─
  async function _routesOSRM(destLat, destLng, via = null) {
    try {
      const puntos = [`${AppState.lng},${AppState.lat}`, via && `${via.lng},${via.lat}`, `${destLng},${destLat}`].filter(Boolean).join(';');
      const url = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${puntos}` +
                  `?alternatives=${via ? 'false' : '3'}&steps=true&overview=full&geometries=geojson`;
      const data = await (await fetch(url, { signal: AbortSignal.timeout(10000) })).json();
      if (data.code !== 'Ok' || !data.routes?.length) return null;
      return data.routes.map(r => ({
        points: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
        distance: r.distance, duration: r.duration,
        steps: r.legs.flatMap((leg, li) => leg.steps.filter(s =>
            !(li < r.legs.length - 1 && s.maneuver.type === 'arrive') && !(li > 0 && s.maneuver.type === 'depart'))).map(s => ({
          type: s.maneuver.type === 'arrive' ? 'DestinationReached' : s.maneuver.type,
          modifier: s.maneuver.modifier || '', road: s.name || '',
          distance: s.distance, duration: s.duration,
          waypoint: { lat: s.maneuver.location[1], lng: s.maneuver.location[0] },
        })),
      }));
    } catch (e) { LOG.warn('Error OSRM:', e.message); return null; }
  }

  // ─── Decodificar polyline de Google ───────────
  function _decodePolyline(encoded) {
    const pts = [];
    let idx = 0, lat = 0, lng = 0;
    while (idx < encoded.length) {
      let b, shift = 0, result = 0;
      do { b = encoded.charCodeAt(idx++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      lat += (result & 1) ? ~(result >> 1) : result >> 1;
      shift = 0; result = 0;
      do { b = encoded.charCodeAt(idx++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      lng += (result & 1) ? ~(result >> 1) : result >> 1;
      pts.push([lat / 1e5, lng / 1e5]);
    }
    return pts;
  }

  function _clearRoute() {
    if (_route) {
      if (typeof _route.remove === 'function') _route.remove();
      else if (typeof _route.removeFrom === 'function' && _map) _map.removeControl(_route);
      _route = null;
    }
    if (_destMk && _map) {
      _map.removeLayer(_destMk);
      _destMk = null;
    }
  }

  // ─── Mover marcador usuario ───────────────────
  function moveUser(lat, lng) {
    if (!_map || !_userMk) return;
    _userMk.setLatLng([lat, lng]);
    if (AppState.navOn) _map.panTo([lat, lng]);
  }

  // ─── Mostrar/ocultar mapa ─────────────────────
  function show() {
    const el = document.getElementById('map');
    if (el) el.classList.add('on');
    setTimeout(() => { if (_map) _map.invalidateSize(); }, 100);
    setTimeout(() => { if (_map) _map.invalidateSize(); }, 500);
  }

  function hide() {
    const el = document.getElementById('map');
    if (el) el.classList.remove('on');
  }

  // ─── Destruir mapa ────────────────────────────
  function destroy() {
    _clearRoute();
    _routes = []; _destKey = ''; _altIdx = 0;
    if (_userMk && _map) _map.removeLayer(_userMk);
    if (_map) { _map.remove(); _map = null; }
    _userMk = null;
  }

  // ─── API pública ──────────────────────────────
  return { init, calcRoute, nextRoute, routeCount, currentRoutePoints, moveUser, show, hide, destroy };

})();
