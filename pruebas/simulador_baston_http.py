# Simulador del bastón para la prueba de integración por software (no sustituye a PI-01 a PI-03 con el bastón físico).
# Uso: sudo python3 pruebas/simulador_baston_http.py  y conectar la app a la IP 127.0.0.1
# Simula el firmware entregado (Anexo E): servidor HTTP en el puerto 80, ruta /datos, JSON
import http.server, json, itertools
seq = itertools.cycle([150, 120, 90, 70, 45, 40, 25, 20, 60, 150])
def estado(cm):
    return "PELIGRO" if cm <= 30 else ("ALERTA" if cm <= 100 else "LIBRE")
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path != '/datos':
            self.send_response(404); self.end_headers(); return
        d = next(seq)
        body = json.dumps({"distancia": d, "estado": estado(d)}).encode()
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Type", "application/json")
        self.end_headers(); self.wfile.write(body)
http.server.ThreadingHTTPServer(("127.0.0.1", 80), H).serve_forever()
