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
        return { text: `¡Vamos! Te llevo a ${dest}.`, commands: { nav: dest } };
      }
    },

    // ── Skill: Parar navegación ────────────────
    stop: {
      patterns: [
        /\b(para|stop|termina|terminemos|llegué|llegue|ya llegué|listo|fin|cancelar|cancela|detente)\b/i,
      ],
      handle() {
        return { text: 'Entendido, paramos aquí.', commands: { stop: true } };
      }
    },

    // ── Skill: Repetir instrucción ─────────────
    repeat: {
      patterns: [
        /\b(repite|repita|otra vez|no escuché|no escuche|no oí|no oi|qué debo|que debo|cómo|como)\b/i,
      ],
      handle() {
        return { text: 'Claro, te repito.', commands: { repeat: true } };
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
          text: `Te faltan ${time} y ${dist} para llegar a ${AppState.destName}.`,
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
        return { text: '¡Con mucho gusto! Siempre aquí para acompañarte.', commands: {} };
      }
    },

    // ── Skill: Estado del asistente ───────────
    status: {
      patterns: [
        /\b(cómo estás|como estás|qué tal|que tal|cómo te va|como te va|estás bien|estas bien)\b/i,
      ],
      handle() {
        return { text: '¡Muy bien! Lista para acompañarte a donde necesites ir.', commands: {} };
      }
    },

    // ── Skill: Emergencia ─────────────────────
    emergency: {
      patterns: [
        /\b(auxilio|emergencia|socorro|peligro|ayuda|accidente|caí|cai|me perdí|me perdi)\b/i,
      ],
      handle() {
        return {
          text: 'Estoy contigo. Quédate tranquilo. Si necesitas parar la ruta di "para". ¿Necesitas ayuda para llamar a alguien?',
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
        return { text: 'Entendido, voy a guardar esta ubicación.', commands: { save: true } };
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
      return `¡Llegaste a ${AppState.destName}! Has completado tu recorrido.`;

    const m   = (st.modifier || '').toLowerCase();
    const c   = st.road ? ` por ${st.road}` : '';
    const d   = st.distance ? ` en ${Math.round(st.distance)} metros` : '';

    if (isFirst) return `¡Vamos a ${AppState.destName}! Son ${td}, aproximadamente ${tt}. Comienza a caminar${c}.`;

    if (m.includes('sharp left'))  return `Giro brusco a la izquierda${c}${d}.`;
    if (m.includes('sharp right')) return `Giro brusco a la derecha${c}${d}.`;
    if (m.includes('slight left')) return `Mantente ligeramente a la izquierda${c}${d}.`;
    if (m.includes('slight right'))return `Mantente ligeramente a la derecha${c}${d}.`;
    if (m.includes('left'))        return `Gira a la izquierda${c}${d}.`;
    if (m.includes('right'))       return `Gira a la derecha${c}${d}.`;
    if (m.includes('uturn'))       return `Da la vuelta completa${c}${d}.`;
    if (m.includes('straight'))    return `Continúa recto${c}${d}.`;
    return `Sigue adelante${c}${d}.`;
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

  async function _interpretar(frase) {
    const f = frase.trim().toLowerCase().replace(WAKE, '');
    if (DETENER.test(f)) return { intencion: 'detener' };
    // Funciones nuevas que el modelo aún no conoce: se resuelven con reglas
    if (CAMBIAR_RUTA.test(f)) return { intencion: 'cambiar_ruta' };
    if (CLIMA.test(f))        return { intencion: 'clima' };
    if (EVENTOS.test(f))      return { intencion: 'eventos' };
    try {
      const r = await fetch(OLLAMA_URL, {
        method: 'POST', signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ model: OLLAMA_MODEL(), stream: false, format: 'json', keep_alive: '30m',
          options: { temperature: 0 }, messages: [{ role: 'user', content: f }] }),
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
        return ia.destino ? { text: `¡Vamos! Te llevo a ${ia.destino}.`, commands: { nav: ia.destino } } : null;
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

      const text = result?.text || 'Puedo llevarte a cualquier lugar. ¿A dónde quieres ir?';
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
