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

  const Skills = {

    // ── Skill: Navegación ──────────────────────
    navigate: {
      patterns: [
        /(?:llévame|llevame|ir|vamos|quiero ir|navega|navegar|cómo llego|como llego|lleva|ve)\s+(?:a|al|hacia|hasta|para)?\s*(.+)/i,
        /(?:quiero|necesito|quisiera)\s+(?:ir|llegar)\s+(?:a|al|hacia)?\s*(.+)/i,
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
        /\b(para|stop|termina|terminemos|llegué|llegue|ya llegué|listo|fin|cancelar|cancela|detente)(?![a-záéíóúñ])/i,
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
          '¡Hola! Soy VozUrbana. ¿A dónde quieres ir hoy?',
          '¡Hola! Estoy lista para acompañarte. ¿Cuál es tu destino?',
          '¡Buenas! Dime a dónde vamos.',
        ];
        return { text: msgs[Math.floor(Math.random() * msgs.length)], commands: {} };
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
          text: 'Tranquilo, estoy contigo. Respira hondo y quédate quieto en un lugar seguro, junto a una pared si puedes. Si hay alguien cerca, pide ayuda en voz alta. Cuando estés listo, dime a dónde quieres ir y te guío.',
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
    const priority = ['emergency', 'stop', 'repeat', 'saveRoute', 'myRoutes',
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
  const PLACES_BO = {
    // La Paz
    'plaza murillo':            'Plaza Murillo La Paz Bolivia',
    'mercado rodríguez':        'Mercado Rodríguez La Paz Bolivia',
    'mercado rodriguez':        'Mercado Rodríguez La Paz Bolivia',
    'sopocachi':                'Sopocachi La Paz Bolivia',
    'miraflores':               'Miraflores La Paz Bolivia',
    'san francisco':            'Iglesia San Francisco La Paz Bolivia',
    'el prado':                 'El Prado La Paz Bolivia',
    'camacho':                  'Avenida Camacho La Paz Bolivia',
    'villa fátima':             'Villa Fátima La Paz Bolivia',
    'villa fatima':             'Villa Fátima La Paz Bolivia',
    'max paredes':              'Max Paredes La Paz Bolivia',
    'cementerio':               'Cementerio General La Paz Bolivia',
    'terminal':                 'Terminal de Buses La Paz Bolivia',
    'aeropuerto':               'Aeropuerto Internacional Viru Viru Bolivia',
    'el alto':                  'El Alto Bolivia',
    'ibc':                      'Instituto Boliviano de la Ceguera La Paz Bolivia',
    'san miguel':               'San Miguel La Paz Bolivia',
    'achumani':                 'Achumani La Paz Bolivia',
    'cota cota':                'Cota Cota La Paz Bolivia',
    'obrajes':                  'Obrajes La Paz Bolivia',
    'calacoto':                 'Calacoto La Paz Bolivia',
    'irpavi':                   'Irpavi La Paz Bolivia',
    'zona sur':                 'Zona Sur La Paz Bolivia',
    'san pedro':                'San Pedro La Paz Bolivia',
    'garita de lima':           'Garita de Lima La Paz Bolivia',
    // Cochabamba
    'plaza 14 de septiembre':   'Plaza 14 de Septiembre Cochabamba Bolivia',
    'cancha':                   'La Cancha Cochabamba Bolivia',
    'quillacollo':              'Quillacollo Cochabamba Bolivia',
    'sacaba':                   'Sacaba Cochabamba Bolivia',
    'tiquipaya':                'Tiquipaya Cochabamba Bolivia',
    'colcapirhua':              'Colcapirhua Cochabamba Bolivia',
    'cala cala':                'Cala Cala Cochabamba Bolivia',
    'recoleta':                 'Recoleta Cochabamba Bolivia',
    'sarco':                    'Sarco Cochabamba Bolivia',
    'mercado calatayud':        'Mercado Calatayud Cochabamba Bolivia',
    'estadio félix capriles':   'Estadio Félix Capriles Cochabamba Bolivia',
    'estadio felix capriles':   'Estadio Félix Capriles Cochabamba Bolivia',
    'uiversidad mayor de san simón': 'UMSS Cochabamba Bolivia',
    'umss':                     'Universidad Mayor de San Simón Cochabamba Bolivia',
    // Santa Cruz
    'plaza 24 de septiembre':   'Plaza 24 de Septiembre Santa Cruz Bolivia',
    'equipetrol':               'Equipetrol Santa Cruz Bolivia',
    'montero':                  'Montero Santa Cruz Bolivia',
    'los pozos':                'Los Pozos Santa Cruz Bolivia',
    'plan 3000':                'Plan 3000 Santa Cruz Bolivia',
    'villa 1ro de mayo':        'Villa 1ro de Mayo Santa Cruz Bolivia',
    // Oruro / Potosí / Sucre
    'plaza 10 de febrero':      'Plaza 10 de Febrero Oruro Bolivia',
    'plaza 6 de agosto':        'Plaza 6 de Agosto Potosí Bolivia',
    'plaza 25 de mayo':         'Plaza 25 de Mayo Sucre Bolivia',
    'cerro rico':               'Cerro Rico Potosí Bolivia',
    // General
    'hospital':                 'Hospital Bolivia',
    'clínica':                  'Clínica Bolivia',
    'clinica':                  'Clínica Bolivia',
    'farmacia':                 'Farmacia Bolivia',
    'supermercado':             'Supermercado Bolivia',
    'mercado':                  'Mercado Bolivia',
    'plaza':                    'Plaza Bolivia',
    'iglesia':                  'Iglesia Bolivia',
    'banco union':              'Banco Unión Bolivia',
    'banco bnb':                'Banco BNB Bolivia',
    'banco fassil':             'Banco Fassil Bolivia',
    'cajero':                   'Cajero Automático Bolivia',
    'universidad':              'Universidad Bolivia',
    'colegio':                  'Colegio Bolivia',
    'escuela':                  'Escuela Bolivia',
    'policía':                  'Policía Bolivia',
    'policia':                  'Policía Bolivia',
    'bomberos':                 'Bomberos Bolivia',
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
    [/(guarda(r)?|graba(r)?) (esta |la )?ruta/i,                                                 'guardar_ruta'],
    [/(mis rutas|rutas guardadas)/i,                                                             'mis_rutas'],
    [/(auxilio|socorro|emergencia|me ca[ií]|me perd[ií]|estoy perdid[oa]|ayuda urgente)/i,     'emergencia'],
    [/^(gracias|muchas gracias|te agradezco)/i,                                                  'gracias'],
    [/^(hola|buen(os|as) (d[ií]as|tardes|noches))[.!]*$/i,                                       'saludo'],
  ];

  async function _interpretar(frase) {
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
      if (j && j.intencion) { LOG.info(`[IA local] ${f} → ${JSON.stringify(j)}`); return j; }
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
      case 'cambiar_ruta':   return { text: '', commands: { altRoute: true } };
      case 'clima':          return { text: '', commands: { weather: true } };
      case 'eventos':        return { text: '', commands: { events: true } };
      case 'estado_baston':  return { text: 'El estado del bastón se muestra en el panel del sensor.', commands: {} };
      default:               return null;
    }
  }

  // ═══════════════════════════════════════════════
  //  API PÚBLICA
  // ═══════════════════════════════════════════════
  return {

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
      for (const [key, val] of Object.entries(PLACES_BO)) {
        if (q.includes(key)) {
          LOG.info(`Lugar en diccionario: "${query}" → "${val}"`);
          return val;
        }
      }
      // Agregar "Bolivia" si no está
      if (!q.includes('bolivia')) return query + ' Bolivia';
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
