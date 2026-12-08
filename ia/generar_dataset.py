"""Genera el conjunto de datos de intenciones de VozUrbana (español de Bolivia)."""
import json, random, unicodedata
random.seed(7)

LUGARES = ["Plaza 14 de Septiembre","Mercado Calatayud","La Cancha","Terminal de Buses","Aeropuerto Jorge Wilstermann",
 "Hospital Viedma","UMSS","Universidad Católica","Plaza Colón","Prado","Cristo de la Concordia","Cala Cala","Recoleta",
 "Quillacollo","Sacaba","Tiquipaya","Mercado 25 de Mayo","Hipermaxi de la América","IC Norte","Parque Lincoln",
 "Instituto Boliviano de la Ceguera","Centro Manuela Gandarillas","Avenida América","Avenida Heroínas","Plaza Sucre",
 "Catedral","Laguna Alalay","Coña Coña","Hospital Obrero","Caja Nacional de Salud","Alcaldía","Correo","Parque Vial",
 "Mercado Fidel Aranibar","Estadio Félix Capriles","Hospital del Niño","Farmacia Chávez","Banco Unión","Cine Center",
 "mi casa","el trabajo","la parada del micro","la iglesia San Francisco","el Paseo Aranjuez","Colcapirhua",
 "San Simón","Universidad Mayor de San Simón","la Católica","Univalle","Universidad del Valle","UPB","Universidad Privada Boliviana",
 "Unifranz","EMI","Escuela Militar de Ingeniería","Cosmos","Udabol","Universidad Salesiana","Facultad de Medicina",
 "Facultad de Tecnología","Hospital Univalle","Clínica Los Olivos","Hospital Elizabeth Seton","Clínica Belga","Policlínico",
 "Mercado Campesino","Mercado La Pampa","Feria de Cala Cala","Plaza de las Banderas","Plaza Quintanilla","Parque de la Familia",
 "Torres Sofer","Teatro Achá","Palacio Portales","Jardín Botánico","Terminal Metropolitana","Correo Central","SEGIP","Migración",
 "el colegio","la universidad","el hospital más cercano","una farmacia","un cajero","el banco más cercano","la plaza principal",
 "la casa de mi tía","la oficina","el gimnasio","la panadería","la tienda de la esquina","el mercado más cercano",
 "Avenida Ayacucho","Avenida Blanco Galindo","Calle Jordán","Calle España","Avenida Oquendo","Avenida Pando",
 "Calle Sucre esquina Antezana","Avenida América y Pando","Calle Jordán número 245","Avenida Heroínas y Ayacucho"]
import re
FEM = ("Avenida","Calle","Plaza","Universidad","Facultad","Clínica","Terminal","Feria","Laguna","Alcaldía","Catedral","Caja",
       "Farmacia","Escuela","Torres","Católica","UPB","EMI","Udabol","Unifranz","Cosmos","Univalle","Migración","Recoleta","Hipermaxi")
MAS = ("Hospital","Mercado","Aeropuerto","Prado","Parque","Estadio","Correo","Cristo","Banco","Cine","Teatro","Palacio","Jardín",
       "SEGIP","Policlínico","Centro","Instituto","Paseo","IC Norte","Mercado")
def articulo(dest):
    if dest.startswith(FEM): return random.choice(["", "la ", "la "])
    if dest.startswith(MAS): return random.choice(["", "el ", "el "])
    return ""

T = {
 "navegar": ["llévame a {d}","llevame a {d}","llévame al {d}","llévame para {d}","quiero ir a {d}",
  "necesito ir a {d}","necesito llegar a {d}","cómo llego a {d}","como llego a {d}","vamos a {d}","ir a {d}",
  "ayúdame a llegar a {d}","ayudame a llegar a {d}","quisiera ir a {d}","guíame hasta {d}","guiame a {d}",
  "dónde queda {d}","donde queda {d}","busca la ruta a {d}","quiero llegar a {d} por favor","a {d} por favor",
  "me puedes llevar a {d}","tengo que ir a {d}","navegar a {d}","ruta a {d}","quiero ir para {d}",
  "tengo clases en {d} llévame","tengo una cita en {d}, cómo llego","me esperan en {d}","oye llévame hasta {d}",
  "quiero que me guíes a {d}","cuál es el camino a {d}","por dónde voy a {d}","indícame cómo ir a {d}",
  "me acompañas a {d}","acompáñame a {d}","vamos para {d}","voy a {d}","me voy a {d}","dirígeme a {d}",
  "como yego a {d}","yévame a {d}","sabes cómo llegar a {d}","quiero caminar hasta {d}",
  "necesito estar en {d} en diez minutos","busca {d}","encuentra {d}","dónde está {d}","a {d}"],
 "detener": ["para","detente","ya llegué","ya llegue","llegué","cancela","cancelar","termina la navegación","basta",
  "para la ruta","ya no quiero ir","detén la guía","stop","fin del recorrido","deja de guiarme","para por favor"],
 "repetir": ["repite","repítelo","otra vez","no escuché","no escuche","no te entendí","qué dijiste","que dijiste",
  "puedes repetir","repite la instrucción","dilo de nuevo","no oí bien","cómo era","perdón no escuché"],
 "tiempo_restante": ["cuánto falta","cuanto falta","cuánto me falta para llegar","estoy cerca","cuántos metros faltan",
  "cuánto tiempo falta","ya casi llego","a cuánto estoy","falta mucho","cuánto queda"],
 "guardar_ruta": ["guarda esta ruta","guardar ruta","guarda este lugar","quiero guardar esta ruta","anota esta ubicación",
  "recuerda este lugar","guarda la ruta por favor","salva esta ruta"],
 "mis_rutas": ["mis rutas","qué rutas tengo","rutas guardadas","mis lugares guardados","cuáles son mis rutas",
  "lee mis rutas","muéstrame mis rutas"],
 "emergencia": ["auxilio","ayuda","socorro","me perdí","me perdi","estoy perdido","estoy perdida","me caí","me cai",
  "peligro","emergencia","necesito ayuda urgente","no sé dónde estoy","me siento mal","llama a alguien"],
 "saludo": ["hola","buenos días","buenas tardes","buenas noches","hola vozurbana","qué tal","oye hola"],
 "gracias": ["gracias","muchas gracias","muy amable","te lo agradezco","gracias por todo"],
 "estado_baston": ["cómo está el bastón","batería del bastón","el bastón está conectado","estado del bastón",
  "cuánta batería tiene el bastón"],
 "cambiar_ruta": ["cambia de ruta","por esta calle no quiero ir","hay mucha gente por aquí, otra ruta","evita esta avenida","dame otra opción","por otro camino","hay otro camino","cambia de ruta para llegar al mismo destino","quiero ir por otro camino","busca otra ruta",
  "llévame por otro lado","otra ruta por favor","quiero otra ruta","cambia el camino","ruta alternativa","vamos por otra calle"],
 "clima": ["cómo está el clima","qué tiempo hace","va a llover","está lloviendo","qué temperatura hace","hace frío afuera",
  "necesito paraguas","cómo está el tiempo hoy","va a hacer calor"],
 "eventos": ["hay algún bloqueo","hay marchas en el camino","está cerrada la calle","hay obras en la ruta","el camino está libre",
  "hay algún problema en la ruta","hay algún evento por aquí","hay conflictos en el camino"],
 "hora": ["qué hora es","qué hora tienes","me dices la hora","qué día es hoy","qué fecha es","es muy tarde","ya es de noche",
  "a qué hora estamos","dime la hora","hora por favor","qué hora será"],
 "desconocido": ["cuéntame un chiste","cuánto es dos más dos","pon música","quién ganó el partido","abre whatsapp","eh","mmm","no sé",
  "ayer fui al mercado","mi mamá está en la cancha","el micro pasa por la américa","qué rico está el api","hay que comprar pan",
  "mañana voy a la universidad","no me digas","sí claro","ajá","oye juan ven acá","ya está","cuánto cuesta","está bien"],
}
PREF = ["", "", "", "", "oye ", "por favor ", "vozurbana ", "voz urbana ", "bos urbana ", "eh ", "a ver ", "disculpa "]
SUF = ["", "", "", " por favor", " porfa", " rápido"]

def sin_tildes(s): return ''.join(c for c in unicodedata.normalize('NFKD', s) if not unicodedata.combining(c))
def ruido(s):
    r = random.random()
    if r < 0.30: s = sin_tildes(s)          # el reconocedor a veces omite tildes
    if random.random() < 0.6: s = s.lower()
    if random.random() < 0.15: s = s.replace("llévame", "llevame").replace("cómo", "como")
    if random.random() < 0.05: s = s.replace(" a la ", " ala ")   # error típico del reconocedor
    return s

def ejemplo(intent):
    t = random.choice(T[intent]); dest = None
    if "{d}" in t:
        dest = random.choice(LUGARES)
        d = dest if dest.startswith(("mi ","el ","la ","una ","un ")) else articulo(dest) + dest
        t = re.sub(r"\b(a|hasta) el ", lambda m: "al " if m.group(1) == "a" else "hasta el ", t.replace("{d}", d))
    frase = ruido((random.choice(PREF) + t + random.choice(SUF)).strip())
    out = {"intencion": intent}
    if dest:
        out["destino"] = dest[0].upper() + dest[1:] if not dest.startswith("mi ") else dest
    return {"entrada": frase, "salida": json.dumps(out, ensure_ascii=False)}

pesos = {"navegar": 45, "hora": 4, "detener": 9, "repetir": 8, "tiempo_restante": 6, "guardar_ruta": 4, "mis_rutas": 4,
         "emergencia": 9, "cambiar_ruta": 5, "clima": 4, "eventos": 4, "saludo": 4, "gracias": 3, "estado_baston": 3, "desconocido": 10}
def lote(n):
    ints = random.choices(list(pesos), weights=pesos.values(), k=n)
    return [ejemplo(i) for i in ints]

SISTEMA = ("Eres el intérprete de comandos de VozUrbana, asistente de movilidad para personas con discapacidad visual "
           "en Cochabamba. Devuelve solo un JSON con la clave \"intencion\" (navegar, detener, repetir, tiempo_restante, "
           "guardar_ruta, mis_rutas, emergencia, cambiar_ruta, clima, eventos, hora, saludo, gracias, estado_baston o desconocido) y, si es navegar, la clave \"destino\".")
def a_chat(e):
    return {"messages": [{"role": "system", "content": SISTEMA}, {"role": "user", "content": e["entrada"]},
                         {"role": "assistant", "content": e["salida"]}]}

train = lote(6000); test = lote(400)
# casos difíciles detectados en las pruebas de la tesis (siempre en el conjunto de prueba)
dificiles = [("llévame para el mercado","navegar","Mercado"),("cómo llego a la terminal","navegar","Terminal"),
 ("ya llegué","detener",None),("no escuché","repetir",None),("me perdí","emergencia",None),
 ("ayúdame a llegar al hospital","navegar","Hospital"),("oye vozurbana llévame a la cancha","navegar","La Cancha"),
 ("tengo clases en la san simón llévame","navegar","San Simón"),("qué hora es","hora",None),("ayer fui al mercado","desconocido",None),
 ("por esta calle no quiero ir","cambiar_ruta",None),("llévame a la upb","navegar","UPB")]
for f, i, d in dificiles:
    o = {"intencion": i}; 
    if d: o["destino"] = d
    test.append({"entrada": f, "salida": json.dumps(o, ensure_ascii=False)})
for nombre, datos in (("train.jsonl", train), ("test.jsonl", test)):
    with open(nombre, "w", encoding="utf-8") as fh:
        for e in datos: fh.write(json.dumps(a_chat(e), ensure_ascii=False) + "\n")
open("sistema.txt", "w", encoding="utf-8").write(SISTEMA)
print(len(train), len(test))
