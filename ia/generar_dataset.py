"""Genera el conjunto de datos de intenciones de VozUrbana (español de Bolivia, Cochabamba).

Usa nombres REALES de lugares y calles (lugares_cochabamba.json, obtenidos de OpenStreetMap)
y separa lugares de entrenamiento y de prueba: la prueba mide si el modelo reconoce
lugares que nunca vio, no si los memorizó.

Uso:  python generar_dataset.py            → train.jsonl, test.jsonl, sistema.txt
      python generar_dataset.py 20000 1000 → tamaños personalizados
Si existe frases_corregidas.jsonl ({"frase","intencion","destino"?} por línea, frases reales
revisadas a mano), se agregan al entrenamiento con más peso.
"""
import json, random, re, sys, unicodedata, os
random.seed(7)
N_TRAIN = int(sys.argv[1]) if len(sys.argv) > 1 else 20000
N_TEST = int(sys.argv[2]) if len(sys.argv) > 2 else 1000
AQUI = os.path.dirname(os.path.abspath(__file__))

SISTEMA = ("Eres el intérprete de comandos de VozUrbana, asistente de movilidad para personas con discapacidad visual "
           "en Cochabamba. Devuelve solo un JSON con la clave \"intencion\" (navegar, detener, repetir, tiempo_restante, "
           "guardar_ruta, mis_rutas, emergencia, cambiar_ruta, clima, eventos, hora, saludo, gracias, estado_baston o desconocido) "
           "y, si es navegar, la clave \"destino\".")

# ── Lugares ───────────────────────────────────────────────────────────────
# Formas habladas habituales (la app las traduce al nombre oficial)
COLOQUIALES = ["San Simón", "la San Simón", "UMSS", "la Católica", "Univalle", "la UPB", "la EMI", "Unifranz", "Cosmos",
    "Udabol", "la Salesiana", "La Cancha", "la terminal", "el aeropuerto", "el Viedma", "el Prado", "el Cristo",
    "la plaza principal", "la Plaza 14", "la Plaza Colón", "la Recoleta", "Cala Cala", "Quillacollo", "Sacaba", "Tiquipaya",
    "Colcapirhua", "la Coña Coña", "el IBC", "el Instituto Boliviano de la Ceguera", "la laguna Alalay", "el Hipermaxi",
    "el IC Norte", "el Cine Center", "el Obrero", "la Caja", "el hospital del niño", "la Alcaldía", "la Gobernación"]
GENERICOS = ["mi casa", "el trabajo", "la oficina", "el colegio", "la universidad", "el hospital más cercano", "una farmacia",
    "la farmacia más cercana", "un cajero", "el banco más cercano", "el mercado más cercano", "la parada del micro",
    "la casa de mi tía", "la casa de mi mamá", "el gimnasio", "la panadería", "la tienda de la esquina", "un baño",
    "la iglesia", "la plaza", "un restaurante", "la parada del trufi"]
datos = json.load(open(os.path.join(AQUI, "lugares_cochabamba.json"), encoding="utf-8"))
OSM_LUG = [l for l in datos["lugares"] if not re.search(r"\d{3,}|[<>/]", l)]
OSM_CAL = [c for c in datos["calles"] if not re.search(r"[<>/]", c)]
random.shuffle(OSM_LUG); random.shuffle(OSM_CAL)
# 15 % de los lugares y calles reales se reservan para la prueba
cut_l, cut_c = int(len(OSM_LUG) * .85), int(len(OSM_CAL) * .85)
LUG = {"train": OSM_LUG[:cut_l], "test": OSM_LUG[cut_l:]}
CAL = {"train": OSM_CAL[:cut_c], "test": OSM_CAL[cut_c:]}

def destino(split):
    r = random.random()
    if r < .45: return random.choice(LUG[split])
    if r < .60: return random.choice(CAL[split])
    if r < .72:  # esquina o cruce
        a, b = random.sample(CAL[split], 2)
        b = re.sub(r"^(Calle|Avenida|Pasaje) ", "", b) if random.random() < .5 else b
        return f"{a} {random.choice(['esquina', 'y', 'casi'])} {b}"
    if r < .78:  # dirección con número
        return f"{random.choice(CAL[split])} {random.choice(['número ', 'nro ', '#', ''])}{random.randint(1, 1999)}"
    if r < .90: return random.choice(COLOQUIALES)
    return random.choice(GENERICOS)

FEM = ("Avenida", "Calle", "Plaza", "Universidad", "Facultad", "Clínica", "Terminal", "Feria", "Laguna", "Alcaldía",
       "Catedral", "Farmacia", "Escuela", "Unidad Educativa", "Iglesia", "Parroquia", "Biblioteca", "Galería", "Gobernación")
MAS = ("Hospital", "Mercado", "Aeropuerto", "Parque", "Estadio", "Correo", "Banco", "Cine", "Teatro", "Museo", "Colegio",
       "Instituto", "Centro", "Coliseo", "Restaurante", "Pasaje", "Templo", "Supermercado", "Policonsultorio")
def con_articulo(d):
    if d.split()[0].lower() in ("el", "la", "los", "las", "mi", "un", "una"): return d
    if d.startswith(FEM): return random.choice(["", "la "]) + d
    if d.startswith(MAS): return random.choice(["", "el "]) + d
    return d

def acortar(d):
    """La gente no dice el nombre completo: «Unidad Educativa René Barrientos» → «el René Barrientos»."""
    m = re.match(r"^(Unidad Educativa|Colegio|Escuela|Hospital|Clínica|Mercado|Iglesia|Parroquia|Farmacia|Banco) (.+)$", d)
    if m and random.random() < .25: return m.group(2)
    return d

# ── Plantillas ────────────────────────────────────────────────────────────
NAV = ["llévame a {d}", "llevame a {d}", "llévame para {d}", "quiero ir a {d}", "necesito ir a {d}", "necesito llegar a {d}",
  "cómo llego a {d}", "como llego a {d}", "vamos a {d}", "ir a {d}", "ayúdame a llegar a {d}", "quisiera ir a {d}",
  "guíame hasta {d}", "guiame a {d}", "dónde queda {d}", "donde queda {d}", "busca la ruta a {d}", "quiero llegar a {d}",
  "a {d}", "me puedes llevar a {d}", "tengo que ir a {d}", "navegar a {d}", "ruta a {d}", "quiero ir para {d}",
  "tengo clases en {d}, llévame", "tengo una cita en {d}, cómo llego", "me esperan en {d}", "llévame hasta {d}",
  "quiero que me guíes a {d}", "cuál es el camino a {d}", "por dónde voy a {d}", "indícame cómo ir a {d}",
  "me acompañas a {d}", "acompáñame a {d}", "vamos para {d}", "voy a {d}", "me voy a {d}", "dirígeme a {d}",
  "como yego a {d}", "yévame a {d}", "sabes cómo llegar a {d}", "quiero caminar hasta {d}", "busca {d}",
  "necesito estar en {d} en diez minutos", "encuentra {d}", "dónde está {d}", "llévame rápido a {d}",
  "ahora quiero ir a {d}", "mejor llévame a {d}", "cambiemos de destino, vamos a {d}", "y para ir a {d}",
  "tengo que comprar en {d}, llévame", "mi amigo me espera en {d}", "hoy necesito ir a {d}", "{d}, llévame",
  "llévame a {d} por favor que estoy apurado", "me podrías guiar hasta {d}", "a qué distancia está {d}, quiero ir"]
T = {
 "detener": ["para", "detente", "ya llegué", "ya llegue", "llegué", "cancela", "cancelar", "termina la navegación", "basta",
  "para la ruta", "ya no quiero ir", "detén la guía", "stop", "fin del recorrido", "deja de guiarme", "para por favor",
  "cancela el viaje", "ya estoy aquí", "ya llegamos", "olvídalo, ya no voy", "suspende la ruta", "termina"],
 "repetir": ["repite", "repítelo", "otra vez", "no escuché", "no escuche", "no te entendí", "qué dijiste", "que dijiste",
  "puedes repetir", "repite la instrucción", "dilo de nuevo", "no oí bien", "cómo era", "perdón no escuché",
  "qué tengo que hacer", "hacia dónde giro", "dime otra vez", "más fuerte por favor", "no capté"],
 "tiempo_restante": ["cuánto falta", "cuanto falta", "cuánto me falta para llegar", "estoy cerca", "cuántos metros faltan",
  "cuánto tiempo falta", "ya casi llego", "a cuánto estoy", "falta mucho", "cuánto queda", "en cuánto llego",
  "a qué hora llego", "cuántas cuadras faltan", "ya estoy por llegar"],
 "guardar_ruta": ["guarda esta ruta", "guardar ruta", "guarda este lugar", "quiero guardar esta ruta", "anota esta ubicación",
  "recuerda este lugar", "salva esta ruta", "agrega esta ruta a mis favoritos", "no olvides este camino"],
 "mis_rutas": ["mis rutas", "qué rutas tengo", "rutas guardadas", "mis lugares guardados", "cuáles son mis rutas",
  "lee mis rutas", "muéstrame mis rutas", "mis favoritos", "a dónde voy siempre"],
 "emergencia": ["auxilio", "ayuda", "socorro", "me perdí", "me perdi", "estoy perdido", "estoy perdida", "me caí", "me cai",
  "peligro", "emergencia", "necesito ayuda urgente", "no sé dónde estoy", "me siento mal", "llama a alguien",
  "me están siguiendo", "me robaron", "me lastimé", "estoy asustado", "no encuentro el camino", "me desorienté",
  "un auto casi me atropella", "estoy mareado"],
 "saludo": ["hola", "buenos días", "buenas tardes", "buenas noches", "hola vozurbana", "qué tal", "oye hola", "cómo estás",
  "buen día", "holi", "qué hay"],
 "gracias": ["gracias", "muchas gracias", "muy amable", "te lo agradezco", "gracias por todo", "eres lo máximo",
  "gracias amiga", "mil gracias", "dios te pague"],
 "estado_baston": ["cómo está el bastón", "batería del bastón", "el bastón está conectado", "estado del bastón",
  "cuánta batería tiene el bastón", "funciona el sensor", "el bastón vibra bien"],
 "cambiar_ruta": ["cambia de ruta", "cambia de ruta para llegar al mismo destino", "quiero ir por otro camino", "busca otra ruta",
  "llévame por otro lado", "otra ruta", "quiero otra ruta", "cambia el camino", "ruta alternativa", "vamos por otra calle",
  "por esta calle no quiero ir", "hay mucha gente por aquí, otra ruta", "evita esta avenida", "dame otra opción",
  "por otro camino", "hay otro camino", "esta calle está fea, cambia", "no me gusta esta ruta", "otra vía"],
 "clima": ["cómo está el clima", "qué tiempo hace", "va a llover", "está lloviendo", "qué temperatura hace", "hace frío afuera",
  "necesito paraguas", "cómo está el tiempo hoy", "va a hacer calor", "llevo chamarra", "hay mucho sol", "hay viento"],
 "eventos": ["hay algún bloqueo", "hay marchas en el camino", "está cerrada la calle", "hay obras en la ruta",
  "el camino está libre", "hay algún problema en la ruta", "hay algún evento por aquí", "hay conflictos en el camino",
  "hay paro de transporte", "están bloqueando", "hay manifestación", "está cortada la avenida"],
 "hora": ["qué hora es", "qué hora tienes", "me dices la hora", "qué día es hoy", "qué fecha es", "es muy tarde",
  "ya es de noche", "a qué hora estamos", "dime la hora", "hora por favor", "qué hora será", "en qué día estamos"],
}
NEGATIVOS = ["cuéntame un chiste", "cuánto es dos más dos", "pon música", "quién ganó el partido", "abre whatsapp", "eh",
  "mmm", "no sé", "no me digas", "sí claro", "ajá", "oye juan ven acá", "ya está", "cuánto cuesta", "está bien",
  "qué rico está el api", "hay que comprar pan", "espérame un ratito", "aló sí mamá", "no, no, eso no", "bueno ya",
  "qué calor que hace hermano", "pásame la sal"]
NEG_LUGAR = ["ayer fui a {d}", "mi mamá está en {d}", "el micro pasa por {d}", "mañana voy a {d}", "trabajé en {d}",
  "mi hermano estudia en {d}", "en {d} venden barato", "conoces {d}", "dicen que {d} es bonito", "vivía cerca de {d}",
  "el otro día había mucha gente en {d}", "{d} queda lejos, ¿no?"]
PREF = [""] * 6 + ["oye ", "por favor ", "vozurbana ", "voz urbana ", "bos urbana ", "eh ", "a ver ", "disculpa ", "amiga ", "este... "]
SUF = [""] * 6 + [" por favor", " porfa", " rápido", " ya", " gracias", " pues"]

def sin_tildes(s): return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c))
def ruido(s):
    """Imita lo que entrega el reconocedor de voz del celular."""
    if random.random() < .30: s = sin_tildes(s)
    if random.random() < .65: s = s.lower()
    if random.random() < .10: s = s.replace("ll", "y")                       # yeísmo
    if random.random() < .05: s = s.replace(" a la ", " ala ")
    if random.random() < .04: s = re.sub(r"\bv", "b", s)
    if random.random() < .05: s = s.replace(",", "")
    return re.sub(r"\s+", " ", s).strip()

def ejemplo(intent, split):
    if intent == "navegar":
        dest = acortar(destino(split))
        t = random.choice(NAV).replace("{d}", con_articulo(dest))
        t = re.sub(r"\ba el ", "al ", t)
        out = {"intencion": "navegar", "destino": re.sub(r"^(el|la|los|las) ", "", dest, flags=re.I)}
    elif intent == "desconocido":
        if random.random() < .5: t = random.choice(NEGATIVOS)
        else: t = re.sub(r"\ba el ", "al ", random.choice(NEG_LUGAR).replace("{d}", con_articulo(acortar(destino(split)))))
        out = {"intencion": "desconocido"}
    else:
        t = random.choice(T[intent]); out = {"intencion": intent}
    return {"entrada": ruido((random.choice(PREF) + t + random.choice(SUF)).strip()), "salida": json.dumps(out, ensure_ascii=False)}

PESOS = {"navegar": 46, "detener": 7, "repetir": 6, "tiempo_restante": 5, "guardar_ruta": 3, "mis_rutas": 3, "emergencia": 7,
         "cambiar_ruta": 5, "clima": 3, "eventos": 3, "hora": 3, "saludo": 3, "gracias": 2, "estado_baston": 2, "desconocido": 12}
def lote(n, split):
    return [ejemplo(i, split) for i in random.choices(list(PESOS), weights=PESOS.values(), k=n)]

def a_chat(e):
    return {"messages": [{"role": "system", "content": SISTEMA}, {"role": "user", "content": e["entrada"]},
                         {"role": "assistant", "content": e["salida"]}]}

if __name__ == "__main__":
    train, test = lote(N_TRAIN, "train"), lote(N_TEST, "test")
    # Casos difíciles detectados en pruebas reales: siempre en la prueba
    dificiles = [("llévame para el mercado", "navegar", "mercado"), ("cómo llego a la terminal", "navegar", "terminal"),
        ("ya llegué", "detener", None), ("no escuché", "repetir", None), ("me perdí", "emergencia", None),
        ("ayúdame a llegar al hospital", "navegar", "hospital"), ("oye vozurbana llévame a la cancha", "navegar", "cancha"),
        ("tengo clases en la san simón llévame", "navegar", "san simón"), ("qué hora es", "hora", None),
        ("ayer fui al mercado", "desconocido", None), ("por esta calle no quiero ir", "cambiar_ruta", None),
        ("llévame a la upb", "navegar", "upb"), ("cambia de ruta para llegar al mismo destino", "cambiar_ruta", None),
        ("para llegar más rápido cambia de ruta", "cambiar_ruta", None), ("mi mamá está en la cancha", "desconocido", None)]
    for f, i, d in dificiles:
        o = {"intencion": i}
        if d: o["destino"] = d
        test.append({"entrada": f, "salida": json.dumps(o, ensure_ascii=False)})
    # Frases reales revisadas a mano (opcional), con peso ×10
    ruta_reales = os.path.join(AQUI, "frases_corregidas.jsonl")
    if os.path.exists(ruta_reales):
        for linea in open(ruta_reales, encoding="utf-8"):
            if not linea.strip(): continue
            r = json.loads(linea); o = {"intencion": r["intencion"]}
            if r.get("destino"): o["destino"] = r["destino"]
            train += [{"entrada": r["frase"], "salida": json.dumps(o, ensure_ascii=False)}] * 10
        print("frases reales agregadas:", ruta_reales)
    random.shuffle(train)
    for nombre, lista in (("train.jsonl", train), ("test.jsonl", test)):
        with open(os.path.join(AQUI, nombre), "w", encoding="utf-8") as fh:
            for e in lista: fh.write(json.dumps(a_chat(e), ensure_ascii=False) + "\n")
    open(os.path.join(AQUI, "sistema.txt"), "w", encoding="utf-8").write(SISTEMA)
    print(len(train), len(test))
