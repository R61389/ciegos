/**
 * Prueba PU-01 / PU-02 / PU-04 del asistente (sin el modelo de Ollama).
 * Ejecuta las 20 instrucciones de la prueba original sobre js/ai.js y comprueba
 * la intención final y el destino extraído usando solo la capa instantánea y
 * las reglas de respaldo (el peor caso: el modelo local no está disponible).
 *
 * Uso:  node pruebas/pu01_asistente.js
 */
'use strict';
const fs = require('fs');
const path = require('path');

global.window = { addEventListener() {} };
global.localStorage = { _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = String(v); } };
global.location = { hostname: 'localhost' };
global.fetch = async () => { throw new Error('modelo local no disponible'); };
global.Blob = class {}; global.document = { createElement() { return { click() {} }; } };
global.URL = { createObjectURL() { return ''; } };
global.AppState = { isNavigating: false, steps: [], currentStep: 0 };

const raiz = path.join(__dirname, '..', 'js');
const utils = fs.readFileSync(path.join(raiz, 'utils.js'), 'utf8')
  .replace(/const LOG[\s\S]*?};\n/, 'const LOG={info(){},warn(){},debug(){},error(){}};\n');
const fuente = utils + fs.readFileSync(path.join(raiz, 'ai.js'), 'utf8') + '\nmodule.exports = AI;';
const m = { exports: {} };
new Function('module', 'exports', 'require', fuente)(m, m.exports, require);
const AI = m.exports;

const CASOS = [
  ['llévame al mercado Calatayud', 'navegar', 'mercado calatayud'],
  ['quiero ir a la plaza 14 de septiembre', 'navegar', 'plaza 14 de septiembre'],
  ['vamos a la UMSS', 'navegar', 'umss'],
  ['llévame para el mercado', 'navegar', 'mercado'],
  ['cómo llego a la terminal', 'navegar', 'terminal'],
  ['necesito llegar al hospital', 'navegar', 'hospital'],
  ['para', 'detener'], ['cancela', 'detener'], ['ya llegué', 'detener'],
  ['repite', 'repetir'], ['no escuché', 'repetir'],
  ['cuánto falta', 'tiempo_restante'], ['hola', 'saludo'], ['gracias', 'gracias'],
  ['auxilio', 'emergencia'], ['me perdí', 'emergencia'],
  ['ayúdame a llegar al hospital', 'navegar', 'hospital'],
  ['guarda esta ruta', 'guardar_ruta'], ['mis rutas', 'mis_rutas'], ['qué hora es', 'hora'],
];

function intencionFinal(capa, cmd) {
  if (cmd.nav) return 'navegar';
  if (cmd.stop) return 'detener';
  if (cmd.repeat) return 'repetir';
  if (cmd.save) return 'guardar_ruta';
  return capa ? capa.intencion : 'desconocido';
}

(async () => {
  let ok = 0, okDestino = 0, conDestino = 0, maxMs = 0;
  for (const [frase, esperada, destino] of CASOS) {
    const t0 = process.hrtime.bigint();
    const capa = await AI.interpretar(frase);
    const r = await AI.ask(frase);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    maxMs = Math.max(maxMs, ms);
    const obtenida = intencionFinal(capa, r.commands);
    const bien = obtenida === esperada;
    if (bien) ok++;
    let dest = '';
    if (destino) {
      conDestino++;
      dest = String(r.commands.nav || '').toLowerCase();
      if (dest === destino) okDestino++;
    }
    console.log(`${bien ? 'OK   ' : 'FALLA'} | ${frase} | esperada: ${esperada} | obtenida: ${obtenida}` +
      `${destino ? ` | destino: «${dest}»` : ''} | capa: ${capa ? 'instantánea' : 'reglas de respaldo'} | ${ms.toFixed(2)} ms`);
  }
  console.log(`\nExactitud de intención: ${ok}/${CASOS.length} = ${(100 * ok / CASOS.length).toFixed(1)} %`);
  console.log(`Destinos extraídos sin fragmentos: ${okDestino}/${conDestino}`);
  console.log(`Tiempo máximo de procesamiento: ${maxMs.toFixed(2)} ms`);

  console.log('\nPU-02 — normalización de lugares (deben quedar en Cochabamba):');
  for (const q of ['mercado Calatayud', 'UMSS', 'terminal', 'aeropuerto', 'hospital viedma', 'plaza principal']) {
    console.log(`  ${q} → ${await AI.normalizePlaceName(q)}`);
  }
})();
