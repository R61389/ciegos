'use strict';

const LOG = {
  info:  (...a) => console.log('[VozUrbana]', ...a),
  warn:  (...a) => console.warn('[VozUrbana]', ...a),
  debug: (...a) => console.debug('[VozUrbana]', ...a),
  error: (...a) => console.error('[VozUrbana]', ...a),
};

/** Elige una de varias frases para que el asistente no suene repetitivo */
function variar(...opciones) { return opciones[Math.floor(Math.random() * opciones.length)]; }

// Los tiempos de espera de red ya se manejan en cada módulo; no ensuciar la consola
window.addEventListener('unhandledrejection', (e) => {
  if (e.reason && (e.reason.name === 'TimeoutError' || e.reason.name === 'AbortError')) e.preventDefault();
});
