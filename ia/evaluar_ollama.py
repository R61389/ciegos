"""Mide la exactitud de un modelo de Ollama sobre test.jsonl.
Uso:  python evaluar_ollama.py vozurbana        (modelo entrenado)
      python evaluar_ollama.py qwen3.5:4b        (modelo base, para comparar)"""
import json, sys, time, urllib.request
modelo = sys.argv[1]
sistema = open("sistema.txt", encoding="utf-8").read()
ok = n = 0; t0 = time.time()
for linea in open("test.jsonl", encoding="utf-8"):
    m = json.loads(linea)["messages"]; esperado = json.loads(m[2]["content"])
    cuerpo = {"model": modelo, "stream": False, "format": "json", "think": False,
              "options": {"temperature": 0}, "messages": [{"role": "system", "content": sistema}, m[1]]}
    req = urllib.request.Request("http://localhost:11434/api/chat", json.dumps(cuerpo).encode(), {"Content-Type": "application/json"})
    salida = json.loads(urllib.request.urlopen(req).read())["message"]["content"]
    try: obt = json.loads(salida)
    except Exception: obt = {}
    bien = obt.get("intencion") == esperado["intencion"] and (esperado["intencion"] != "navegar" or esperado.get("destino", "").lower() in str(obt.get("destino", "")).lower())
    ok += bien; n += 1
    if not bien: print("FALLA:", m[1]["content"], "->", salida)
print(f"\n{modelo}: {ok}/{n} = {ok/n:.1%}   tiempo medio {1000*(time.time()-t0)/n:.0f} ms por frase")
