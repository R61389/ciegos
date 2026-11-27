# Modelo de intenciones de VozUrbana

Ajuste fino de Qwen2.5-1.5B-Instruct (Unsloth, QLoRA) para convertir instrucciones de voz en JSON
(`{"intencion": "navegar", "destino": "Mercado Calatayud"}`).

| Modelo | Exactitud (test.jsonl, 307 frases sintéticas) | Tiempo medio |
|---|---|---|
| qwen3.5:4b sin ajuste | 64,2 % | 4 687 ms |
| vozurbana (ajustado) | 99,0 % | 2 384 ms |

1. `python generar_dataset.py` → `train.jsonl` y `test.jsonl`
2. Entrenar con `entrenar_vozurbana_colab.ipynb` en Google Colab (GPU T4) → `vozurbana-q4_k_m.gguf`
3. `ollama create vozurbana -f Modelfile`
4. `python evaluar_ollama.py vozurbana`

La app (`js/ai.js`) consulta el modelo en `http://localhost:11434`; si no responde, usa las reglas locales.
La orden de detenerse se resuelve siempre con una regla, sin depender del modelo.
