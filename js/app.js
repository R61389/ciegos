/**
 * app.js — Controlador principal VozUrbana
 * Orquesta todos los módulos, maneja el flujo conversacional
 */

'use strict';

// ─── Utils globales ───────────────────────────
const Utils = {
  fmtDistSh(m) {
    if (!m && m !== 0) return '--';
    return m >= 1000 ? (m / 1000).toFixed(1) + 'km' : Math.round(m) + 'm';
  },
  fmtDistSp(m) {
    if (!m) return '';
    return m >= 1000 ? (m / 1000).toFixed(1) + ' kilómetros' : Math.round(m) + ' metros';
  },
  fmtTimeSp(s) {
    if (!s) return '';
    const m = Math.ceil(s / 60);
    if (m >= 60) return `${Math.floor(m / 60)} hora${Math.floor(m / 60) > 1 ? 's' : ''} y ${m % 60} minutos`;
    return m === 1 ? '1 minuto' : `${m} minutos`;
  },
  fmtTimeEta(s) {
    if (!s) return '--';
    const m = Math.ceil(s / 60);
    return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`;
  },
};

// ─── Estado global ────────────────────────────
const AppState = {
  // GPS
  lat: null, lng: null, gpsOk: false, acc: null,
  // Navegación
  navOn:    false,
  steps:    [],
  stepIdx:  0,
  elapsed:  0,
  totalSec: 0,
  remSec:   0,
  destName: '',
  destLat:  null,
  destLng:  null,
  // Flujo
  confirming:   false,
  pending:      null,    // {name, lat, lng}
  // Guardar ruta
  savingRoute:  false,   // true cuando se pregunta si guardar
  lastRouteDist: null,   // metros de la última ruta completada
  lastRouteSec:  null,   // segundos de la última ruta completada
};

// ─── App principal ────────────────────────────
const App = (() => {

  // ─── Comandos de control ────────────────────
  // Nota: el filtro "vozurbana" se aplica en voice.js antes de llegar aquí.
  // Estos arrays solo detectan lo que viene DESPUÉS del prefijo.

  const STOP_WORDS  = ['para', 'stop', 'termina', 'llegué', 'ya llegué',
                       'listo', 'fin', 'terminamos', 'cancelar', 'detente'];
  const ALTO_WORDS  = ['alto', 'silencio', 'cállate', 'desactívate', 'apágate'];
  const SAVE_WORDS  = [
    'guarda esta ubicación', 'guarda la ruta',   'guardar ubicación',
    'guarda este lugar',     'memoriza',          'guarda la dirección',
    'guardar ruta',          'guardar lugar',     'guarda esta dirección',
    'guarda esta ruta',      'guardar esta ruta', 'guardar aquí',
  ];
  const ROUTES_WORDS = ['mis rutas', 'rutas guardadas', 'lugares guardados',
                        'ver rutas', 'mostrar rutas'];

  let _initialized = false;

  // ─── Inicializar app ─────────────────────────
  function init() {
    AI.precalentar();
    if (_initialized) return;
    _initialized = true;

    LOG.info('VozUrbana iniciando...');

    // ── Módulo ESP32 (bastón inteligente) ──
    SensorPanel.init();
    // Reconexión automática al último bastón usado (el usuario no necesita escribir la IP)
    const ipBaston = localStorage.getItem('esp32_ip');
    if (ipBaston) setTimeout(() => ESP32Service.connect(ipBaston), 1500);
    document.getElementById('esp-log-clear')?.addEventListener('click', () => {
      EventLog.clear();
      const list = document.getElementById('esp-log-list');
      if (list) list.innerHTML = '<div class="esp-log-empty">Sin registros aún.<br>Conecta el ESP32 para comenzar.</div>';
    });

    // ── Módulo Rutas Guardadas ──
    RoutesPanel.init();

    // ── Modal ElevenLabs ──
    _initELSettings();

    // Reloj
    UI.updateClock();
    setInterval(UI.updateClock, 30000);

    // Iniciar reactores visuales
    UI.initReactor('rc');
    UI.initReactor('rc2');
    UI.initParticles('bg-c');

    // GPS
    Navigation.startGPS(
      (lat, lng, acc) => {
        AppState.gpsOk = true;
        UI.setIdleSt('Listo — Toca para comenzar');
        UI.setGPS(`GPS ±${acc}m`);
        const d = document.getElementById('dgps');
        const f = document.getElementById('fgps');
        if (d) d.textContent = `±${acc}m`;
        if (f) f.style.width = Math.min(100, Math.max(20, 100 - acc / 3)) + '%';
        const l = document.getElementById('lgps');
        if (l) l.textContent = `GPS ±${acc}m ✓`;
        LOG.info(`GPS listo: ${lat.toFixed(4)}, ${lng.toFixed(4)} ±${acc}m`);
        if (acc > 1000) {
          Voice.speak('Un detalle: tu ubicación no es muy precisa, tiene un margen de unos ' + Math.round(acc / 1000) + ' kilómetros, así que las rutas pueden fallar. Con el celular y el GPS activado te guío mucho mejor.');
        }
        Voice.speak(variar('¡Hola! Ya sé dónde estás. Toca la pantalla cuando quieras y empezamos.', '¡Hola, qué gusto! Ya tengo tu ubicación. Toca la pantalla y salimos.'));
      },
      (err) => {
        UI.setIdleSt('Activa el GPS en el navegador');
        Voice.speak('Para guiarte necesito saber dónde estás. Por favor, permite el acceso a la ubicación en el navegador.');
      }
    );

    // Callbacks de navegación
    Navigation.setCallbacks(
      _onNavStep,
      _onNavArrived,
      (lat, lng, acc) => {
        UI.setGPS(`GPS ±${acc}m`);
      }
    );

    // Input de texto
    const inp = document.getElementById('msginp');
    if (inp) {
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          _sendTextMessage();
        }
      });
      inp.addEventListener('input', function() {
        this.style.height = '40px';
        this.style.height = Math.min(this.scrollHeight, 80) + 'px';
      });
    }

    document.getElementById('btnsnd')?.addEventListener('click', _sendTextMessage);

    // Teclado global
    document.addEventListener('keydown', (e) => {
      const idle = document.getElementById('s-idle');
      if ((e.key === 'Enter' || e.key === ' ') && !idle?.classList.contains('off')) {
        _onTapIdle({ clientX: innerWidth / 2, clientY: innerHeight / 2 });
      }
    });

    LOG.info('App inicializada');
  }

  // ─── Tap en pantalla idle ─────────────────────
  function _onTapIdle(e) {
    UI.spawnRipple(e.clientX || innerWidth / 2, e.clientY || innerHeight / 2);

    if (!AppState.gpsOk) {
      Voice.speakNow('Un momentito, todavía estoy ubicándote.');
      return;
    }

    UI.showMain();

    setTimeout(() => {
      const msg = AI.isOnline
        ? `${new Date().getHours() < 12 ? 'Buenos días' : new Date().getHours() < 19 ? 'Buenas tardes' : 'Buenas noches'}, soy VozUrbana y voy a acompañarte. Háblame con naturalidad, no hace falta que digas mi nombre. ¿A dónde quieres ir? Por ejemplo: llévame al mercado.`
        : 'Hola. Estoy sin conexión, pero dime a dónde quieres ir y lo intento.';
      UI.showAIBubble(msg);
      UI.setMid('IA local ✓');
      UI.setWakeActive(false);
      Voice.speak(msg, () => Voice.listen('dest', _onVoiceResult));
    }, 400);
  }

  // ─── Manejar resultado de voz ─────────────────
  // Nota: "text" ya llega SIN el prefijo "vozurbana" (filtrado en voice.js).
  // Un text vacío significa que el usuario solo dijo "vozurbana" sin comando.
  async function _onVoiceResult(text, mode, sinWake = false) {
    if (Voice.speaking) return; // anti-bucle

    const t = text.toLowerCase().trim();
    LOG.info(`Vozurbana [${mode}]: "${t || '(vacío)'}"`);

    // ── ALTO — desactivar asistente completamente ──
    if (ALTO_WORDS.some(w => t === w || (!sinWake && t.startsWith(w)))) {
      _onAlto();
      return;
    }

    // ── COMANDO VACÍO — solo dijeron "vozurbana" ──
    if (!t) {
      _onOnlyWakeWord(mode);
      return;
    }

    // ── Confirmación guardar ruta — PRIORIDAD MÁXIMA ──
    if (AppState.savingRoute) {
      const si = ['sí','si','yes','claro','dale','quiero','guardar','bueno','afirmativo','correcto'];
      const no = ['no','nope','negativo','omitir','saltar','cancela'];

      if (si.some(w => t === w || t.startsWith(w))) {
        LOG.info('Guardar ruta: SÍ');
        AppState.savingRoute = false;
        _doSaveCurrentRoute();
        return;
      }
      if (no.some(w => t === w || t.startsWith(w))) {
        LOG.info('Guardar ruta: NO');
        AppState.savingRoute = false;
        _stopNav();
        return;
      }
      Voice.speakNow('Di sí para guardarla, o no para omitir.');
      setTimeout(() => Voice.listen('confirm', _onVoiceResult), 1300);
      return;
    }

    // ── Confirmación de destino ──
    if (AppState.confirming || mode === 'confirm') {
      const si = ['sí','si','yes','claro','correcto','ese','eso','vamos',
                  'adelante','ok','okey','dale','confirmo','afirmativo',
                  'quiero','llévame','voy'];
      const no = ['no','nope','otro','diferente','equivocado','cambia',
                  'otro lugar','negativo','cancela'];

      LOG.info(`Confirmación vozurbana: "${t}"`);

      if (si.some(w => t === w || t.startsWith(w + ' ') || t.endsWith(' ' + w))) {
        _onConfirm(true); return;
      }
      if (no.some(w => t === w || t.startsWith(w + ' ') || t.endsWith(' ' + w))) {
        _onConfirm(false); return;
      }

      Voice.speakNow('¿Es ese lugar? Dime sí o no.');
      setTimeout(() => Voice.listen('confirm', _onVoiceResult), 1400);
      return;
    }

    // ── Durante navegación: el intérprete decide (evita que «para llegar…» detenga la guía) ──
    if (AppState.navOn) {
      const ia = await AI.interpretar(t);
      if (sinWake && (!ia || ia.intencion === 'desconocido')) { LOG.debug(`Ignorado (no es orden): "${t}"`); return; }
      UI.showUserBubble(t);
      if (ia?.intencion === 'detener') {
        const m = variar('De acuerdo, nos detenemos aquí.', 'Listo, paramos. Aquí sigo si me necesitas.');
        UI.showAIBubble(m);
        Voice.speakNow(m, _stopNav);
        return;
      }
      if (ia?.intencion === 'repetir') {
        const inst = document.getElementById('nvmain')?.textContent;
        if (inst) { Voice.speakNow(inst); UI.showAIBubble(inst); }
        return;
      }
      _handleFreeChat(t);
      return;
    }

    // ── Modo destino (fuera de navegación) ──
    if (mode === 'dest' || mode === 'free') {
      const ia = await AI.interpretar(t);
      // Fuera de conversación y sin «vozurbana»: solo órdenes claras (evita charlas de alrededor)
      if (sinWake === 'fuera' && (!ia || ia.intencion === 'desconocido')) { LOG.debug(`Ignorado: "${t}"`); return; }
      if (sinWake === 'fuera') Voice.abrirConversacion?.();
      UI.showUserBubble(t);
      if (ia && ia.intencion === 'navegar' && ia.destino) _searchAndNavigate(ia.destino);
      else if (ia && ia.intencion !== 'navegar') _handleFreeChat(t);
      else _searchAndNavigate(t);
      return;
    }

    // ── Conversación libre ──
    UI.showUserBubble(t);
    _handleFreeChat(t);
  }

  // ── Solo dijeron "vozurbana" — responder y esperar ──
  function _onOnlyWakeWord(mode) {
    let m;
    if (AppState.savingRoute)    m = 'Di sí para guardarla, o no para omitir.';
    else if (AppState.confirming) m = '¿Es ese lugar? Dime sí o no.';
    else if (AppState.navOn)      m = variar('Aquí estoy, dime.', 'Te escucho, ¿qué necesitas?');
    else                          m = variar('Te escucho. ¿A dónde vamos?', 'Aquí estoy. ¿A dónde quieres ir?');

    UI.showAIBubble(m);
    Voice.speakNow(m, () => Voice.listen(mode || Voice.mode, _onVoiceResult));
  }

  // ── "vozurbana alto" — apagar asistente ──
  function _onAlto() {
    LOG.info('Vozurbana ALTO — asistente en espera');
    Voice.cancel();
    if (AppState.navOn) {
      Navigation.stopTimers();
      MapEngine.hide();
      UI.hideNav();
    }
    AppState.navOn       = false;
    AppState.confirming  = false;
    AppState.savingRoute = false;

    const m = 'De acuerdo, me quedo en silencio. Cuando me necesites, solo di vozurbana.';
    UI.showAIBubble(m);
    UI.setMid('En espera — di «vozurbana»');
    UI.setWakeActive(false);

    // Hablar con síntesis pero NO reactivar el mic en callback
    // El mic sigue activo solo para detectar el próximo "vozurbana"
    Voice.speak(m);
  }

  // ─── Búsqueda y navegación ────────────────────
  async function _searchAndNavigate(query) {
    UI.showTyping(true);
    UI.setMid('Buscando ' + query + '...');

    const place = await Navigation.searchPlace(query);
    UI.showTyping(false);

    if (!place) {
      const m = `Uy, no encontré ${query}. ¿Me lo dices con otro nombre o con una referencia cercana?`;
      UI.showAIBubble(m);
      Voice.speak(m, () => Voice.listen('dest', _onVoiceResult));
      return;
    }

    AppState.pending = place;
    _confirmPlace(place.name);
  }

  function _confirmPlace(name) {
    AppState.confirming = true;
    // Cambiar modo ANTES de hablar para que cualquier reconocimiento
    // que ocurra durante la síntesis ya tenga el modo correcto
    Voice.setMode('confirm');
    const short = name.split(',')[0].trim();
    UI.showConfirm(name);
    const m = variar(`Encontré ${short}. ¿Es ahí a donde quieres ir?`, `Tengo ${short}. ¿Vamos para allá? Dime sí o no.`);
    UI.showAIBubble(m);
    // Hablar y luego activar escucha en modo confirm
    Voice.speak(m, () => {
      LOG.info('Activando escucha para confirmación...');
      Voice.listen('confirm', _onVoiceResult);
    });
  }

  function _onConfirm(yes) {
    UI.hideConfirm();
    AppState.confirming = false;

    if (yes) {
      UI.showUserBubble('Sí');
      _checkAndLaunch(AppState.pending);
    } else {
      UI.showUserBubble('No');
      AppState.pending = null;
      const m = variar('Está bien. ¿A qué lugar quieres ir entonces?', 'Ningún problema. Dime otro lugar.');
      UI.showAIBubble(m);
      Voice.speak(m, () => Voice.listen('dest', _onVoiceResult));
    }
  }

  async function _checkAndLaunch(place) {
    const checking = 'Revisando el camino, un momento.';
    UI.showAIBubble(checking);
    Voice.speak(checking);
    UI.setMid('Verificando condiciones...');

    const { notes, dist, timeSec } = await Navigation.checkRoadConditions(place);

    let info = '';
    if (dist && timeSec) {
      const distStr = Utils.fmtDistSp(dist);
      const timeStr = Utils.fmtTimeSp(timeSec);
      if (notes.length > 0) {
        info = `Hay ${notes[0]}. La distancia es ${distStr} y tardarás unos ${timeStr} caminando.`;
      } else {
        info = `El camino está despejado. Son ${distStr}, aproximadamente ${timeStr} caminando.`;
      }
      AppState.totalSec = timeSec;
      AppState.remSec   = timeSec;
    } else {
      info = notes.length > 0
        ? 'Hay algunas condiciones en el camino. Te guiaré con cuidado.'
        : 'El camino parece despejado. ¡Vamos!';
    }

    AppState.destName = place.name;
    AppState.destLat  = place.lat;
    AppState.destLng  = place.lng;
    // Guardar datos de ruta para el save posterior
    AppState.lastRouteDist = dist   || null;
    AppState.lastRouteSec  = timeSec || null;

    UI.showAIBubble(info);
    Voice.speak(info, () => setTimeout(_launchNav, 400));
  }


  // ─── Acompañamiento durante la navegación ─────
  let _ultimaVoz = 0;
  let _acompanamiento = null;
  const AVISO_IMPREVISTOS = ' Eso sí, no tengo noticias en tiempo real de marchas o bloqueos; si escuchas algo raro, detente en un lugar seguro y avísame.';

  async function _cambiarRuta() {
    if (!AppState.navOn) {
      const m = 'Primero dime a dónde quieres ir y después buscamos otro camino.';
      UI.showAIBubble(m); Voice.speakNow(m); return;
    }
    Voice.speakNow(variar('Dame un momento, busco otro camino.', 'Claro, miro por qué otras calles podemos ir.'));
    if (!(await MapEngine.nextRoute())) {
      const m = 'Busqué, pero no hay otro camino para llegar allí. Seguimos por esta ruta, que es la mejor.';
      UI.showAIBubble(m); Voice.speakNow(m);
    }
  }

  function _informarCierres(siempre) {
    Entorno.cierres(MapEngine.currentRoutePoints()).then(m => {
      const hay = m.startsWith('Ojo');
      if (!siempre && !hay) return;
      const texto = siempre ? m + AVISO_IMPREVISTOS : m;
      UI.showAIBubble(texto); Voice.speak(texto); _ultimaVoz = Date.now();
    });
  }

  function _iniciarAcompanamiento() {
    clearInterval(_acompanamiento);
    _ultimaVoz = Date.now();
    _acompanamiento = setInterval(() => {
      if (!AppState.navOn || Voice.speaking || Date.now() - _ultimaVoz < 100000) return;
      const rem = (AppState.steps || []).slice(AppState.stepIdx || 0).reduce((s, x) => s + (x.distance || 0), 0);
      const m = variar(`Vas muy bien. Nos quedan ${Utils.fmtDistSp(rem)} para llegar a ${AppState.destName}, unos ${Utils.fmtTimeSp(AppState.remSec || 0)}.`, `Seguimos juntos. Ya falta menos: ${Utils.fmtDistSp(rem)}, más o menos ${Utils.fmtTimeSp(AppState.remSec || 0)}.`, `Todo en orden. Faltan ${Utils.fmtDistSp(rem)} y yo sigo atento al camino.`);
      UI.showAIBubble(m); Voice.speak(m); _ultimaVoz = Date.now();
    }, 20000);
  }

  // ─── Lanzar navegación ────────────────────────
  function _launchNav() {
    AppState.navOn = true;
    MapEngine.init('map', AppState.lat, AppState.lng);
    UI.showNav();
    MapEngine.show();
    UI.setMid('→ ' + AppState.destName);

    MapEngine.calcRoute(AppState.destLat, AppState.destLng, {
      onRoute: async (rt, useSec) => {
        const dist = Utils.fmtDistSp(rt.summary.totalDistance);
        const time = Utils.fmtTimeSp(useSec);

        const inst = await AI.generateNavInstruction(
          AppState.steps[0], true, dist, time
        );

        const pre = rt.index > 0
          ? `Claro, vamos por otro camino: esta es la opción ${rt.index + 1} de ${rt.total}. `
          : (rt.total > 1 ? '' : '');
        UI.updateNavStep(inst, AppState.steps[0],
          AppState.steps.reduce((s, x) => s + (x.distance || 0), 0));
        UI.showAIBubble(pre + inst);
        Voice.speakNow(pre + inst);
        _ultimaVoz = Date.now();
        _informarCierres(false);
        _iniciarAcompanamiento();

        Navigation.startTimers((elapsed, remSec) => {
          UI.updateHUD(elapsed, remSec);
        });

        Navigation.watchGPS();

        // Durante nav: escuchar en modo libre — vozurbana requerido en voice.js
        Voice.setMode('free');
        Voice.listen('free', _onVoiceResult);
        UI.setWakeActive(false);
      },
      onError: () => {
        const m = 'No logré armar la ruta, perdona. ¿Probamos con otro destino o con una referencia cercana?';
        UI.showAIBubble(m);
        Voice.speakNow(m, () => _stopNav());
      }
    });
  }

  // ─── Callbacks de navegación ──────────────────
  async function _onNavStep(inst, step, distRem) {
    LOG.info('Nuevo paso:', inst);
    UI.updateNavStep(inst, step, distRem);
    UI.showAIBubble(inst);
    Voice.speakNow(inst);
    _ultimaVoz = Date.now();
    // Tras hablar, volver a wake word mode
    // (speakNow ya llama _resumeMic vía voice.js)
  }

  function _onNavArrived() {
    const m = variar(`¡Llegamos a ${AppState.destName}! Lo hiciste muy bien. Fue un gusto acompañarte.`, `¡Listo, ya estás en ${AppState.destName}! Excelente recorrido.`);
    UI.showAIBubble(m);
    // Tras celebrar, preguntar si desea guardar la ruta
    Voice.speakNow(m, () => setTimeout(_askSaveRoute, 1200));
  }

  // ─── Preguntar si guardar ruta ────────────────
  function _askSaveRoute() {
    const short = AppState.destName.split(',')[0].trim();
    const m = `¿Quieres que guarde ${short} en tus lugares favoritos para la próxima vez?`;
    AppState.savingRoute = true;
    Voice.setMode('confirm');
    UI.showAIBubble(m);
    Voice.speak(m, () => Voice.listen('confirm', _onVoiceResult));
  }

  function _doSaveCurrentRoute() {
    const short = AppState.destName.split(',')[0].trim();
    RoutesPanel.addRoute(
      AppState.destName,
      AppState.destLat,
      AppState.destLng,
      AppState.lastRouteDist,
      AppState.lastRouteSec
    );
    const m = `¡Hecho! Guardé ${short}. La próxima vez solo pídemelo y te traigo.`;
    UI.showAIBubble(m);
    Voice.speak(m, _stopNav);
    LOG.info(`[App] Ruta guardada: ${AppState.destName}`);
  }

  // ─── Detener navegación ───────────────────────
  function _stopNav() {
    if (!AppState.navOn) return;
    AppState.navOn = false;
    clearInterval(_acompanamiento);
    Navigation.stopTimers();
    Navigation.stopGPS();
    MapEngine.hide();
    UI.hideNav();
    UI.setMid('Asistente listo');

    // Reiniciar GPS watch para la próxima navegación
    Navigation.watchGPS();

    AppState.steps   = [];
    AppState.stepIdx = 0;
    AppState.elapsed = 0;

    const m = variar('Terminamos el recorrido. ¿Vamos a algún otro lugar?', 'Listo por ahora. Si quieres ir a otro sitio, aquí estoy.');
    UI.showAIBubble(m);
    Voice.speak(m, () => Voice.listen('dest', _onVoiceResult));
  }

  // ─── Chat libre con el asistente ──────────────
  async function _handleFreeChat(text) {
    const t = text.toLowerCase();

    // Guardar ubicación / ruta actual
    if (SAVE_WORDS.some(w => t.includes(w))) {
      if (AppState.destName) {
        _doSaveCurrentRoute();
      } else {
        // Guardar posición GPS actual sin destino específico
        if (AppState.lat && AppState.lng) {
          RoutesPanel.addRoute(
            `Mi ubicación ${new Date().toLocaleTimeString('es', { hour:'2-digit', minute:'2-digit' })}`,
            AppState.lat, AppState.lng, null, null
          );
          const m = 'Listo, guardé tu ubicación actual en tus rutas.';
          UI.showAIBubble(m);
          Voice.speakNow(m);
        } else {
          const m = 'Todavía no tengo tu ubicación GPS. Espera un momento.';
          UI.showAIBubble(m);
          Voice.speakNow(m);
        }
      }
      setTimeout(() => {
        if (!AppState.navOn) Voice.listen('dest', _onVoiceResult);
      }, 500);
      return;
    }

    // Ver rutas guardadas
    if (ROUTES_WORDS.some(w => t.includes(w))) {
      RoutesPanel.open();
      const n   = SavedRoutes.count();
      const m   = n > 0
        ? `Tienes ${n} ruta${n > 1 ? 's' : ''} guardada${n > 1 ? 's' : ''}. Te las muestro en pantalla.`
        : 'Aún no tienes rutas guardadas. Cuando llegues a un lugar puedes guardarla.';
      UI.showAIBubble(m);
      Voice.speakNow(m);
      setTimeout(() => {
        if (!AppState.navOn) Voice.listen('dest', _onVoiceResult);
      }, 500);
      return;
    }


    // Repetir instrucción
    if (t.includes('repite') || t.includes('otra vez') || t.includes('qué debo')) {
      const inst = document.getElementById('nvmain')?.textContent;
      if (inst) { Voice.speakNow(inst); UI.showAIBubble(inst); }
      return;
    }

    // Asistente (modelo local con respaldo de reglas)
    UI.showTyping(true);
    const { text: aiText, commands } = await AI.ask(text);
    UI.showTyping(false);

    if (aiText) { UI.showAIBubble(aiText); Voice.speakNow(aiText); }
    if (commands.stop && AppState.navOn)  setTimeout(_stopNav, 1800);
    if (commands.repeat && AppState.navOn) {
      const inst = document.getElementById('nvmain')?.textContent;
      if (inst) setTimeout(() => { Voice.speakNow(inst); UI.showAIBubble(inst); }, 900);
    }
    if (commands.nav) setTimeout(() => _searchAndNavigate(commands.nav), 1500);
    if (commands.save) setTimeout(_doSaveCurrentRoute, 900);
    if (commands.showRoutes) RoutesPanel.open();
    if (commands.altRoute) _cambiarRuta();
    if (commands.weather) {
      Entorno.clima(AppState.lat, AppState.lng).then(m => { UI.showAIBubble(m); Voice.speakNow(m); _ultimaVoz = Date.now(); });
    }
    if (commands.events) _informarCierres(true);

    // Volver a escuchar — siempre en modo 'dest' (filtro vozurbana activo en voice.js)
    setTimeout(() => {
      Voice.listen(AppState.navOn ? 'free' : 'dest', _onVoiceResult);
    }, 500);
  }

  // ─── Enviar mensaje de texto ──────────────────
  async function _sendTextMessage() {
    const inp = document.getElementById('msginp');
    if (!inp) return;
    const txt = inp.value.trim().replace(/^(voz ?urbana|vozurbana)[,\s]*/i, '');
    if (!txt) return;
    inp.value = ''; inp.style.height = '40px';
    // Mismo flujo que la voz: respeta la confirmación, el modo destino y la navegación
    const modo = AppState.confirming ? 'confirm' : (AppState.navOn ? 'free' : 'dest');
    _onVoiceResult(txt, modo);
  }


  // ─── ElevenLabs Settings Modal ───────────────
  function _initELSettings() {
    const btn     = document.getElementById('el-settings-btn');
    const modal   = document.getElementById('el-modal');
    const close   = document.getElementById('el-modal-close');
    const keyInp  = document.getElementById('el-api-key');
    const voiceSel= document.getElementById('el-voice-select');
    const testBtn = document.getElementById('el-test-btn');
    const saveBtn = document.getElementById('el-save-btn');
    const fetchBtn= document.getElementById('el-fetch-voices');

    if (!btn || !modal) return;

    // Pre-rellenar si ya hay config
    if (keyInp)   keyInp.value = ElevenLabs.apiKey;
    if (voiceSel) _populateVoiceSelect(voiceSel, ElevenLabs.voiceId, ElevenLabs.presetVoices);

    // Toggle mostrar/ocultar clave
    document.getElementById('el-toggle-key')?.addEventListener('click', () => {
      if (!keyInp) return;
      keyInp.type = keyInp.type === 'password' ? 'text' : 'password';
    });

    // Actualizar badge si ya está configurado
    const badge = document.getElementById('el-active-badge');
    if (badge) badge.style.display = ElevenLabs.isConfigured() ? 'flex' : 'none';

    btn.addEventListener('click', () => {
      modal.classList.add('open');
      if (typeof Motion !== 'undefined') {
        Motion.animate(modal.querySelector('.el-modal-box'),
          { opacity: [0, 1], scale: [0.93, 1] },
          { duration: 0.3, easing: [0.34, 1.56, 0.64, 1] });
      }
    });

    const _closeModal = () => {
      if (typeof Motion !== 'undefined') {
        Motion.animate(modal.querySelector('.el-modal-box'),
          { opacity: [1, 0], scale: [1, 0.93] },
          { duration: 0.22 }).then(() => modal.classList.remove('open'));
      } else { modal.classList.remove('open'); }
    };

    close?.addEventListener('click', _closeModal);
    modal.addEventListener('click', e => { if (e.target === modal) _closeModal(); });

    testBtn?.addEventListener('click', async () => {
      const key = keyInp?.value.trim();
      if (!key) { _elStatus('Ingresa tu API Key primero', 'warn'); return; }
      ElevenLabs.configure({ apiKey: key, voiceId: voiceSel?.value });
      testBtn.disabled = true;
      testBtn.textContent = 'Probando…';
      _elStatus('Generando audio…', 'info');
      const ok = await ElevenLabs.testVoice();
      testBtn.disabled = false;
      testBtn.textContent = 'Probar';
      _elStatus(ok ? '✓ Voz funcionando correctamente' : '✗ Error — verifica tu API Key', ok ? 'ok' : 'err');
    });

    fetchBtn?.addEventListener('click', async () => {
      const key = keyInp?.value.trim();
      if (!key) { _elStatus('Ingresa tu API Key primero', 'warn'); return; }
      ElevenLabs.configure({ apiKey: key });
      fetchBtn.disabled = true;
      fetchBtn.textContent = 'Cargando…';
      const voices = await ElevenLabs.fetchUserVoices();
      fetchBtn.disabled = false;
      fetchBtn.textContent = 'Cargar mis voces';
      if (voices.length > 0) {
        _populateVoiceSelect(voiceSel, ElevenLabs.voiceId, voices);
        _elStatus(`✓ ${voices.length} voces encontradas`, 'ok');
      } else {
        _elStatus('No se pudieron cargar voces', 'err');
      }
    });

    saveBtn?.addEventListener('click', () => {
      const key     = keyInp?.value.trim();
      const voiceId = voiceSel?.value;
      if (!key) { _elStatus('Ingresa tu API Key', 'warn'); return; }
      ElevenLabs.configure({ apiKey: key, voiceId });
      _elStatus('✓ Configuración guardada', 'ok');
      setTimeout(_closeModal, 1200);
      // Actualizar badge en header
      const badge = document.getElementById('el-active-badge');
      if (badge) badge.style.display = ElevenLabs.isConfigured() ? 'flex' : 'none';
    });
  }

  function _populateVoiceSelect(select, currentId, voices) {
    if (!select) return;
    select.innerHTML = voices.map(v =>
      `<option value="${v.id}" ${v.id === currentId ? 'selected' : ''}>${v.name}</option>`
    ).join('');
  }

  function _elStatus(msg, type) {
    const el = document.getElementById('el-status-msg');
    if (!el) return;
    el.textContent = msg;
    el.className   = `el-status ${type || ''}`;
  }

  // ─── API pública ──────────────────────────────
  return {
    init,
    onTapIdle: _onTapIdle,
    // Navegar a ruta guardada (llamado desde RoutesPanel)
    navigateTo(route) {
      if (!AppState.gpsOk) {
        Voice.speakNow('Necesito tu ubicación GPS para navegar.');
        return;
      }
      AppState.pending = { name: route.name, lat: route.lat, lng: route.lng };
      AppState.lastRouteDist = route.distMeters;
      AppState.lastRouteSec  = route.timeSec;
      const short = route.name.split(',')[0].trim();
      const m = `¡Vamos a ${short}! Dame un segundo que preparo el camino.`;
      UI.showAIBubble(m);
      Voice.speakNow(m, () => _checkAndLaunch(AppState.pending));
    },
  };

})();

// ─── Arranque ────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
