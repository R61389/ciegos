/**
 * ai.js — Motor de inteligencia local VozUrbana
 * Arquitectura inspirada en OpenJarvis: skills modulares + detección de intención
 * 100% offline — sin dependencias de APIs externas de IA
 */

'use strict';

const AI = (() => {

  let _history = [];
  const MAX_HISTORY = 20;
  let _online = navigator.onLine;

  window.addEventListener('online',  () => { _online = true;  LOG.info('Red: online');  });
  window.addEventListener('offline', () => { _online = false; LOG.info('Red: offline'); });

  // ═══════════════════════════════════════════════
  //  SKILLS — módulos de intención (estilo OpenJarvis)
  // ═══════════════════════════════════════════════

  function _saludoHora(d = new Date()) {
    const h = d.getHours();
    return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  }
  function _horaTexto(d = new Date()) {
    let h = d.getHours() % 12 || 12; const m = d.getMinutes(), hh = d.getHours();
    const parte = hh < 12 ? 'de la mañana' : hh < 19 ? 'de la tarde' : 'de la noche';
    const min = m === 0 ? '' : m === 15 ? ' y cuarto' : m === 30 ? ' y media' : ` y ${m}`;
    return `${h === 1 ? 'la una' : 'las ' + h}${min} ${parte}`;
  }

  const Skills = {

    // ── Skill: Navegación ──────────────────────
    navigate: {
      patterns: [
        /(?:llévame|llevame|ir|vamos|quiero ir|navega|navegar|cómo llego|como llego|lleva|ve)\s+(?:(?:al|a la|a|hacia|hasta|para)\s+)?(?:(?:el|la)\s+)?(.+)/i,
        /(?:quiero|necesito|quisiera)\s+(?:ir|llegar)\s+(?:(?:al|a la|a|hacia|hasta)\s+)?(?:(?:el|la)\s+)?(.+)/i,
        /(?:a|al|hacia|hasta)\s+(.+)\s+(?:por favor|porfavor|porfa)/i,
        /^(?:a|al)\s+(.+)/i,
      ],
      handle(m, match) {
        const dest = match?.[1]?.trim();
        if (!dest) return null;
        return { text: variar(`¡Claro! Busco ${dest}.`, `Muy bien, vamos a ${dest}. Déjame buscarlo.`), commands: { nav: dest } };
      }
    },

    // ── Skill: Parar navegación ────────────────
    stop: {
      patterns: [
        // Órdenes breves: «para» solo cuenta como orden si no forma parte de una frase de destino
        /^(?:\S+\s+){0,2}(para|stop|termina|terminemos|listo|fin|cancelar|cancela|detente)(?:\s+(?:ya|por favor|porfa|la ruta|la navegaci[oó]n))?[.!]*$/i,
        /(?:^|\s)(?:ya\s+)?llegu[eé](?![a-záéíóúñ])/i,
      ],
      handle() {
        return { text: variar('De acuerdo, nos detenemos aquí.', 'Listo, paramos. Aquí sigo si me necesitas.'), commands: { stop: true } };
      }
    },

    // ── Skill: Repetir instrucción ─────────────
    repeat: {
      patterns: [
        /\b(repite|repita|otra vez|no escuché|no escuche|no oí|no oi|qué debo|que debo)(?![a-záéíóúñ])/i,
      ],
      handle() {
        return { text: variar('Claro, te lo repito.', 'Sin problema, otra vez.'), commands: { repeat: true } };
      }
    },

    // ── Skill: Tiempo restante ─────────────────
    timeLeft: {
      patterns: [
        /\b(cuánto|cuanto|falta|tiempo|cuándo llego|cuando llego|lejos|cerca)\b/i,
      ],
      handle() {
        if (!AppState.navOn)
          return { text: '¿A dónde quieres ir? Dime el nombre del lugar.', commands: {} };
        const dist = Utils.fmtDistSp(AppState.steps?.slice(AppState.stepIdx || 0)
          .reduce((s, x) => s + (x.distance || 0), 0) || 0);
        const time = Utils.fmtTimeSp(AppState.remSec || 0);
        return {
          text: variar(`Ya falta menos: unos ${time}, ${dist} para llegar a ${AppState.destName}.`, `Te quedan ${dist}, más o menos ${time}. Vas muy bien.`),
          commands: {}
        };
      }
    },

    // ── Skill: Saludo ──────────────────────────
    greet: {
      patterns: [
        /^(hola|buenos días|buenas tardes|buenas noches|buenos dias|hey|oye|buenas)\b/i,
      ],
      handle() {
        const msgs = [
          `¡${_saludoHora()}! Qué gusto escucharte. ¿A dónde quieres ir hoy?`,
          `¡${_saludoHora()}! Aquí estoy para acompañarte. ¿Cuál es tu destino?`,
          `¡Hola! ${_saludoHora()}. Cuando quieras, dime a dónde vamos.`,
        ];
        return { text: msgs[Math.floor(Math.random() * msgs.length)], commands: {} };
      }
    },

    // ── Skill: Hora y fecha ───────────────────
    hora: {
      patterns: [/(qu[eé] hora|la hora|qu[eé] d[ií]a es|qu[eé] fecha|es (muy )?tarde)/i],
      handle() {
        const d = new Date(), h = d.getHours();
        const dias = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
        const meses = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
        let t = `Son ${_horaTexto(d)}, del ${dias[d.getDay()]} ${d.getDate()} de ${meses[d.getMonth()]}.`;
        if (h >= 19 || h < 6) t += ' Ya está oscuro y hay menos gente en la calle; vamos con calma y por avenidas iluminadas.';
        else if (h >= 12 && h < 14) t += ' Es hora de almuerzo, puede haber más gente y micros en las calles.';
        return { text: t, commands: {} };
      }
    },

    // ── Skill: Gratitud ────────────────────────
    thanks: {
      patterns: [
        /\b(gracias|muchas gracias|muy amable|te lo agradezco|excelente)\b/i,
      ],
      handle() {
        return { text: variar('¡De nada! Para eso estoy.', 'Con mucho gusto. Me alegra acompañarte.', 'No hay de qué, seguimos juntos.'), commands: {} };
      }
    },

    // ── Skill: Estado del asistente ───────────
    status: {
      patterns: [
        /\b(cómo estás|como estás|qué tal|que tal|cómo te va|como te va|estás bien|estas bien)\b/i,
      ],
      handle() {
        return { text: variar('¡Muy bien, gracias por preguntar! ¿Y tú cómo vas?', 'Todo bien por aquí, lista para acompañarte.'), commands: {} };
      }
    },

    // ── Skill: Emergencia ─────────────────────
    emergency: {
      patterns: [
        /\b(auxilio|emergencia|socorro|peligro|ayuda|accidente|me caí|me cai|me perdí|me perdi|estoy perdid[oa])(?![a-záéíóúñ])/i,
      ],
      handle() {
        return {
          text: variar('Estoy aquí contigo, no estás solo. Respira hondo. Quédate en un lugar seguro, junto a una pared si puedes, y si hay alguien cerca pide ayuda en voz alta. Cuando te sientas listo, dime a dónde quieres ir y te llevo paso a paso.', 'Tranquilidad, no te dejo. Primero respira con calma y busca una pared o un lugar donde apoyarte. Si escuchas gente cerca, pide ayuda. Luego dime a dónde vamos y lo resolvemos juntos.'),
          commands: {}
        };
      }
    },

    // ── Skill: Guardar ruta ───────────────────
    saveRoute: {
      patterns: [
        /\b(guarda|guardar|salva|salvar|registra|anota)\b.*(ruta|lugar|ubicación|ubicacion|destino|aquí|aqui)\b/i,
        /\b(esta ubicación|esta ubicacion|este lugar)\b/i,
      ],
      handle() {
        return { text: 'Muy bien, guardo este lugar para la próxima.', commands: { save: true } };
      }
    },

    // ── Skill: Mis rutas ──────────────────────
    myRoutes: {
      patterns: [
        /\b(mis rutas|ver rutas|rutas guardadas|lugares guardados|mis lugares|historial)\b/i,
      ],
      handle() {
        const n = typeof SavedRoutes !== 'undefined' ? SavedRoutes.count() : 0;
        if (n === 0)
          return { text: 'No tienes rutas guardadas aún. Al terminar una navegación te preguntaré si deseas guardarla.', commands: {} };
        return { text: `Tienes ${n} ruta${n > 1 ? 's' : ''} guardada${n > 1 ? 's' : ''}. Abre el panel de rutas para verlas.`, commands: { showRoutes: true } };
      }
    },

    // ── Skill: Clima / información general ────
    info: {
      patterns: [
        /\b(clima|tiempo|temperatura|llueve|lluvia|calor|frío|frio)\b/i,
      ],
      handle() {
        return { text: 'No tengo acceso al clima en este momento. ¿Te llevo a algún lugar?', commands: {} };
      }
    },
  };

  // ═══════════════════════════════════════════════
  //  MOTOR DE INTENCIÓN — evalúa skills en orden
  // ═══════════════════════════════════════════════
  function _detectIntent(msg) {
    const m = msg.trim();

    // Orden de prioridad: emergencia > stop > repeat > navigate > resto
    const priority = ['emergency', 'stop', 'repeat', 'hora', 'saveRoute', 'myRoutes',
                      'timeLeft', 'greet', 'thanks', 'status', 'info', 'navigate'];

    for (const name of priority) {
      const skill = Skills[name];
      for (const pat of skill.patterns) {
        const match = m.match(pat);
        if (match) {
          LOG.info(`[Skill] "${name}" activado`);
          return skill.handle(m, match);
        }
      }
    }
    return null;
  }

  // ═══════════════════════════════════════════════
  //  DICCIONARIO DE LUGARES BOLIVIANOS
  // ═══════════════════════════════════════════════
  // Formas habladas → nombre como figura en OpenStreetMap (Cochabamba).
  // Solo nombres: las coordenadas siempre vienen del buscador de mapas.
  const PLACES_BO = {
    // Universidades
    'san simón':                'Universidad Mayor de San Simón',
    'san simon':                'Universidad Mayor de San Simón',
    'umss':                     'Universidad Mayor de San Simón',
    'u m s s':                  'Universidad Mayor de San Simón',
    'la mayor':                 'Universidad Mayor de San Simón',
    'católica':                 'Universidad Católica Boliviana San Pablo',
    'catolica':                 'Universidad Católica Boliviana San Pablo',
    'ucb':                      'Universidad Católica Boliviana San Pablo',
    'univalle':                 'Universidad Privada del Valle',
    'universidad del valle':    'Universidad Privada del Valle',
    'hospital univalle':        'Hospital Univalle',
    'upb':                      'Universidad Privada Boliviana',
    'privada boliviana':        'Universidad Privada Boliviana',
    'unifranz':                 'Unifranz',
    'franz tamayo':             'Unifranz',
    'udabol':                   'UDABOL',
    'aquino':                   'UDABOL',
    'emi':                      'Escuela Militar de Ingeniería',
    'escuela militar':          'Escuela Militar de Ingeniería',
    'cosmos':                   'Universidad Técnica Privada Cosmos',
    'unitepc':                  'Universidad Técnica Privada Cosmos',
    'salesiana':                'Universidad Salesiana',
    'facultad de medicina':     'Facultad de Medicina',
    // Lugares de referencia
    'terminal':                 'Terminal de Buses Cochabamba',
    'aeropuerto':               'Aeropuerto Internacional Jorge Wilstermann',
    'hospital viedma':          'Hospital Viedma',
    'viedma':                   'Hospital Viedma',
    'plaza principal':          'Plaza 14 de Septiembre',
    'plaza 14':                 'Plaza 14 de Septiembre',
    'plaza colón':              'Plaza Cristobal Colón',
    'plaza colon':              'Plaza Cristobal Colón',
    'el prado':                 'Paseo El Prado',
    'cristo':                   'Cristo de la Concordia',
    'mercado calatayud':        'Mercado Calatayud',
    'calatayud':                'Mercado Calatayud',
    'estadio':                  'Estadio Félix Capriles',
    'félix capriles':           'Estadio Félix Capriles',
    'felix capriles':           'Estadio Félix Capriles',
  };

  // ═══════════════════════════════════════════════
  //  GENERADOR DE INSTRUCCIONES DE NAVEGACIÓN
  // ═══════════════════════════════════════════════
  function _fallbackStep(st, isFirst, td, tt) {
    if (st.type === 'DestinationReached')
      return variar(`¡Llegamos! Estás en ${AppState.destName}. Lo hiciste muy bien.`,
                    `¡Listo, ya estás en ${AppState.destName}! Buen trabajo.`);

    const m   = (st.modifier || '').toLowerCase();
    const c   = st.road ? ` por ${st.road}` : '';
    const d   = st.distance ? ` en ${Math.round(st.distance)} metros` : '';

    if (isFirst) return variar(
      `Perfecto, vamos juntos a ${AppState.destName}. Son ${td}, más o menos ${tt} caminando. Empieza${c}; yo te aviso de cada giro.`,
      `¡Vamos a ${AppState.destName}! Tenemos ${td} por delante, unos ${tt}. Arranca${c} con calma; aquí estoy contigo.`);

    const ahora = variar('Ahora, ', 'Bien, ', 'Atento: ', '');
    if (m.includes('sharp left'))  return `${ahora}gira bien a la izquierda${c}${d}.`;
    if (m.includes('sharp right')) return `${ahora}gira bien a la derecha${c}${d}.`;
    if (m.includes('slight left')) return `${ahora}ve un poco hacia la izquierda${c}${d}.`;
    if (m.includes('slight right'))return `${ahora}ve un poco hacia la derecha${c}${d}.`;
    if (m.includes('left'))        return `${ahora}gira a la izquierda${c}${d}.`;
    if (m.includes('right'))       return `${ahora}gira a la derecha${c}${d}.`;
    if (m.includes('uturn'))       return `Tenemos que dar la vuelta${c}${d}. Tranquilo, con cuidado.`;
    if (m.includes('straight'))    return variar(`Sigue derecho${c}${d}.`, `Continúa recto${c}${d}, vas bien.`);
    return variar(`Sigue adelante${c}${d}.`, `Seguimos${c}${d}.`);
  }

  // ═══════════════════════════════════════════════
  //  MODELO ENTRENADO (Ollama local) + REGLA DE SEGURIDAD
  // ═══════════════════════════════════════════════
  // Ollama corre en la misma computadora que sirve la app (también al abrirla desde el celular)
  const OLLAMA_URL   = localStorage.getItem('ollama_url') ||
    `http://${location.hostname || 'localhost'}:11434/api/chat`;
  const OLLAMA_MODEL = () => localStorage.getItem('ollama_model') || 'vozurbana';
  // La orden de detenerse nunca depende del modelo
  const DETENER = /^(oye |a ver |eh |vozurbana )*(para|detente|stop|cancela|cancelar|basta)( la ruta| la navegaci[oó]n)?( por favor| porfa)?$/i;

  const CAMBIAR_RUTA = /(cambia(r)?( de| la)? (ruta|camino)|otra ruta|otro camino|ruta alternativa|por otro lado|por otra calle)/i;
  const CLIMA   = /(clima|qu[eé] tiempo hace|c[oó]mo est[aá] el tiempo|va a llover|est[aá] lloviendo|lluvia|temperatura|hace (fr[ií]o|calor))/i;
  const EVENTOS = /(bloqueo|marcha|protesta|conflicto|cerrad|cierre|obras?\b|evento|est[aá] libre el camino|(el )?camino est[aá] libre|problema(s)? en (el|la) (camino|ruta))/i;
  const WAKE = /^(oye |a ver )?(voz ?urbana|bos ?urbana|vos ?urbana|boz ?urbana)[,\s]*/i;

  // Órdenes frecuentes: respuesta instantánea sin esperar al modelo
  const NAVEGAR = /^(?:por favor |porfa )?(?:ll[eé]vame|vamos|quiero ir|necesito ir|quisiera ir|me llevas|gu[ií]ame|dir[ií]geme|ay[uú]dame a llegar|c[oó]mo llego|ir)(?: por favor)? (?:a la |al |a |hasta (?:el |la )?|hacia (?:el |la )?)(.{3,}?)(?: por favor| porfa)?[.?!]*$/i;
  const RAPIDAS = [
    [/(cu[aá]nto (me |nos )?falta|cu[aá]nto tiempo|a qu[eé] distancia|ya (casi )?llego|falta mucho)/i, 'tiempo_restante'],
    [/^(rep[ií]te(lo|me)?|rep[ií]tame|otra vez|no (te )?(escuch[eé]|o[ií]))\b/i,              'repetir'],
    [/(qu[eé] hora|la hora|qu[eé] d[ií]a es( hoy)?|qu[eé] fecha)/i,                         'hora'],
    [/(guarda(r)?|graba(r)?) (esta |la )?ruta/i,                                                 'guardar_ruta'],
    [/(descarga|exporta|baja|guarda) (mis |las )?frases/i,                                     'exportar_frases'],
    [/(mis rutas|rutas guardadas)/i,                                                             'mis_rutas'],
    [/(auxilio|socorro|emergencia|me ca[ií]|me perd[ií]|estoy perdid[oa]|ayuda urgente)/i,     'emergencia'],
    [/^(gracias|muchas gracias|te agradezco)/i,                                                  'gracias'],
    [/^(hola|buen(os|as) (d[ií]as|tardes|noches))[.!]*$/i,                                       'saludo'],
  ];

  // Registro de frases reales (para revisarlas y reentrenar). Solo queda en este dispositivo.
  function _registrar(frase, res, fuente) {
    try {
      const k = 'vu_frases', l = JSON.parse(localStorage.getItem(k) || '[]');
      l.push({ frase, intencion: res?.intencion || null, destino: res?.destino || null, fuente, t: new Date().toISOString() });
      localStorage.setItem(k, JSON.stringify(l.slice(-2000)));
    } catch (_) {}
  }
  function exportarFrases() {
    const l = JSON.parse(localStorage.getItem('vu_frases') || '[]');
    const blob = new Blob([l.map(x => JSON.stringify(x)).join('\n')], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'frases_vozurbana.jsonl'; a.click();
    return l.length;
  }

  async function _interpretar(frase) {
    const r = await _interpretarSinRegistro(frase);
    _registrar(frase, r, r?._fuente || (r ? 'reglas' : 'ninguna'));
    if (r) delete r._fuente;
    return r;
  }

  async function _interpretarSinRegistro(frase) {
    const f = frase.trim().toLowerCase().replace(WAKE, '');
    if (DETENER.test(f)) return { intencion: 'detener' };
    const nav = f.match(NAVEGAR);
    if (nav) return { intencion: 'navegar', destino: nav[1].trim() };
    for (const [re, intencion] of RAPIDAS) if (re.test(f)) return { intencion };
    // Funciones nuevas que el modelo aún no conoce: se resuelven con reglas
    if (CAMBIAR_RUTA.test(f)) return { intencion: 'cambiar_ruta' };
    if (CLIMA.test(f))        return { intencion: 'clima' };
    if (EVENTOS.test(f))      return { intencion: 'eventos' };
    try {
      const r = await fetch(OLLAMA_URL, {
        method: 'POST', signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ model: OLLAMA_MODEL(), stream: false, format: 'json', keep_alive: '30m',
          options: { temperature: 0, num_ctx: 512, num_predict: 40 }, messages: [{ role: 'user', content: f }] }),
      });
      const j = JSON.parse((await r.json()).message.content);
      if (j && j.intencion) { LOG.info(`[IA local] ${f} → ${JSON.stringify(j)}`); j._fuente = 'modelo'; return j; }
    } catch (e) {
      LOG.debug('Modelo local no disponible, se usan las reglas:', e.message);
    }
    return null;
  }

  function _desdeIntencion(ia) {
    switch (ia.intencion) {
      case 'navegar':
        return ia.destino ? { text: variar(`¡Claro! Busco ${ia.destino}.`, `Muy bien, vamos a ${ia.destino}.`), commands: { nav: ia.destino } } : null;
      case 'detener':        return Skills.stop.handle();
      case 'repetir':        return Skills.repeat.handle();
      case 'tiempo_restante':return Skills.timeLeft.handle();
      case 'guardar_ruta':   return Skills.saveRoute.handle();
      case 'mis_rutas':      return Skills.myRoutes.handle();
      case 'emergencia':     return Skills.emergency.handle();
      case 'saludo':         return Skills.greet.handle();
      case 'gracias':        return Skills.thanks.handle();
      case 'hora':           return Skills.hora.handle();
      case 'exportar_frases': { const n = exportarFrases(); return { text: `Listo, descargué ${n} frases en el archivo frases_vozurbana. Con ellas podemos entrenarme mejor.`, commands: {} }; }
      case 'cambiar_ruta':   return { text: '', commands: { altRoute: true } };
      case 'clima':          return { text: '', commands: { weather: true } };
      case 'eventos':        return { text: '', commands: { events: true } };
      case 'estado_baston': {
        // Respuesta hablada: el usuario no ve el panel del sensor
        const est = (typeof ESP32Service !== 'undefined') ? ESP32Service.getState() : 'disconnected';
        if (est !== 'connected') {
          return { text: est === 'reconnecting' || est === 'connecting'
            ? 'Estoy intentando conectarme con el bastón. Revisa que esté encendido.'
            : 'El bastón no está conectado. Enciéndelo y pídele a un acompañante que escriba su dirección en el panel del sensor.', commands: {} };
        }
        const d = ESP32Service.getDistance();
        return { text: d == null ? 'El bastón está conectado.'
          : `El bastón está conectado. El obstáculo más cercano está a ${Math.round(d)} centímetros.`, commands: {} };
      }
      default:               return null;
    }
  }

  // ═══════════════════════════════════════════════
  //  API PÚBLICA
  // ═══════════════════════════════════════════════
  return {
    exportarFrases,

    /** Devuelve {intencion, destino?} o null si no hay modelo ni regla de seguridad aplicable */
    interpretar: _interpretar,

    /** Carga el modelo en memoria al iniciar la app, para que la primera orden responda rápido */
    precalentar() {
      fetch(OLLAMA_URL, { method: 'POST', body: JSON.stringify({ model: OLLAMA_MODEL(), stream: false,
        keep_alive: '30m', messages: [{ role: 'user', content: 'hola' }] }) })
        .then(() => LOG.info(`[IA local] Modelo ${OLLAMA_MODEL()} listo`))
        .catch(() => LOG.info('[IA local] Ollama no disponible; se usarán las reglas locales'));
    },

    async ask(userMsg) {
      LOG.info(`🧠 Procesando: "${userMsg.slice(0, 60)}"`);

      // 1) Modelo entrenado; 2) si no responde, habilidades locales por reglas
      const ia = await _interpretar(userMsg);
      const result = (ia && _desdeIntencion(ia)) || _detectIntent(userMsg);

      // texto vacío = la acción responde por su cuenta (clima, cambio de ruta, cierres)
      const text = result ? result.text : variar('Perdona, no te entendí bien. ¿Me lo repites? Por ejemplo: llévame al mercado.', 'Disculpa, no capté eso. ¿Me lo dices de otra forma?');
      const commands = result?.commands || {};

      // Guardar historial
      _history.push({ r: 'user',  t: userMsg });
      _history.push({ r: 'model', t: text });
      if (_history.length > MAX_HISTORY) _history.splice(0, 2);

      return { text, commands };
    },

    async normalizePlaceName(query) {
      const q = query.toLowerCase().trim();
      // Buscar en diccionario local
      for (const [key, val] of Object.entries(PLACES_BO).sort((x, y) => y[0].length - x[0].length)) {
        if (new RegExp(`(^|\\s)${key}(\\s|$)`).test(q)) {
          LOG.info(`Lugar en diccionario: "${query}" → "${val}"`);
          return val;
        }
      }
      return query;
    },

    async generateNavInstruction(step, isFirst, totalDist, totalTime) {
      return _fallbackStep(step, isFirst, totalDist, totalTime);
    },

    clearHistory() {
      _history = [];
      LOG.info('Historial limpiado');
    },

    get isOnline() { return _online; },
  };

})();
