# Modelo de intenciones de VozUrbana

Ajuste fino de Qwen2.5-1.5B-Instruct (Unsloth, QLoRA) para convertir instrucciones de voz en JSON
(`{"intencion": "navegar", "destino": "Mercado Calatayud"}`).

| Versión | Datos | Exactitud | Tiempo medio |
|---|---|---|---|
| qwen3.5:4b sin ajuste | — | 64,2 % (307 frases) | 4 687 ms |
| vozurbana v1 | 3 000 frases sintéticas | 99,0 % (307 frases) | 2 384 ms |
| vozurbana v2 | 3 000 + cambiar ruta, clima, eventos | 100 % en Colab (307 frases) | — |
| vozurbana v3 | 20 000 frases, 795 lugares y 1 209 calles reales | 99,4 % (1 015 frases, lugares no vistos) | 388 ms |

Desde la v3 la prueba usa lugares y calles **que no aparecen en el entrenamiento** (15 % reservado).

## Entrenar (todo en un cuaderno)
1. Abrir `entrenar_vozurbana_colab.ipynb` en Google Colab, GPU T4, **Ejecutar todo**. El cuaderno
   genera los datos, entrena, evalúa por intención y descarga `vozurbana-q4_k_m.gguf`.
2. Copiar el `.gguf` a esta carpeta: `ollama rm vozurbana` y `ollama create vozurbana -f Modelfile`
3. `python evaluar_ollama.py vozurbana` (usa `test.jsonl`). Usar siempre el `Modelfile` de esta carpeta: su lista de
   intenciones debe coincidir con la del entrenamiento (con una lista vieja, cambiar_ruta bajó al 13 %).

## Mejorar con frases reales
La app guarda lo que escucha en el dispositivo. Para descargarlo: decir «descarga mis frases» o el botón
«Frases para entrenar» (configuración de voz) → `frases_vozurbana.jsonl`. Revisadas a mano, se guardan como
`frases_corregidas.jsonl` (`{"frase", "intencion", "destino"}` por línea); el cuaderno las agrega con peso ×10.

`lugares_cochabamba.json` contiene nombres tomados de OpenStreetMap (© colaboradores de OpenStreetMap, ODbL).
La orden de detenerse se resuelve siempre con una regla en la app, sin depender del modelo.
