"""Mide la exactitud de un modelo de Ollama sobre test.jsonl, con el mismo criterio que el cuaderno de Colab.
Uso:  python evaluar_ollama.py vozurbana        (modelo entrenado)
      python evaluar_ollama.py qwen3.5:4b        (modelo base, para comparar)"""
import json, sys, time, unicodedata, collections, urllib.request
modelo = sys.argv[1]
# Mismo mensaje de sistema que el Modelfile y el entrenamiento (no se lee de sistema.txt para evitar versiones viejas)
sistema = ("Eres el intérprete de comandos de VozUrbana, asistente de movilidad para personas con discapacidad visual en "
           "Cochabamba. Devuelve solo un JSON con la clave \"intencion\" (navegar, detener, repetir, tiempo_restante, "
           "guardar_ruta, mis_rutas, emergencia, cambiar_ruta, clima, eventos, hora, saludo, gracias, estado_baston o "
           "desconocido) y, si es navegar, la clave \"destino\".")
norm = lambda s: "".join(c for c in unicodedata.normalize("NFKD", str(s or "").lower()) if not unicodedata.combining(c)).strip()
bien, total, inventadas = collections.Counter(), collections.Counter(), collections.Counter()
validas = {"navegar", "detener", "repetir", "tiempo_restante", "guardar_ruta", "mis_rutas", "emergencia", "cambiar_ruta",
           "clima", "eventos", "hora", "saludo", "gracias", "estado_baston", "desconocido"}
fallas = []; t0 = time.time()
for linea in open("test.jsonl", encoding="utf-8"):
    m = json.loads(linea)["messages"]; esp = json.loads(m[2]["content"])
    cuerpo = {"model": modelo, "stream": False, "format": "json", "think": False,
              "options": {"temperature": 0}, "messages": [{"role": "system", "content": sistema}, m[1]]}
    req = urllib.request.Request("http://localhost:11434/api/chat", json.dumps(cuerpo).encode(), {"Content-Type": "application/json"})
    salida = json.loads(urllib.request.urlopen(req).read())["message"]["content"]
    try: obt = json.loads(salida)
    except Exception: obt = {}
    d_esp, d_obt = norm(esp.get("destino")), norm(obt.get("destino"))
    ok = obt.get("intencion") == esp["intencion"] and (esp["intencion"] != "navegar" or
         d_esp in d_obt or (len(d_obt) > 3 and d_obt in d_esp))
    total[esp["intencion"]] += 1; bien[esp["intencion"]] += ok
    if obt.get("intencion") not in validas: inventadas[str(obt.get("intencion"))] += 1
    if not ok: fallas.append(f"  {m[1]['content']}  ->  {salida.strip()}   (esperado: {m[2]['content']})")
n = sum(total.values()); ok = sum(bien.values())
print("\nAlgunas fallas:"); print("\n".join(fallas[:40]))
print("\nPor intención:")
for k in sorted(total): print(f"  {k:16s} {bien[k]:4d}/{total[k]:<4d} {bien[k]/total[k]:.1%}")
if inventadas: print("\nIntenciones que no existen en la app:", dict(inventadas))
print(f"\n{modelo}: {ok}/{n} = {ok/n:.1%}   tiempo medio {1000*(time.time()-t0)/n:.0f} ms por frase")
