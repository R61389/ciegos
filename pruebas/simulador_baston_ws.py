# Simulador del firmware: emite distancias por WebSocket (puerto 81), igual que el ESP32
import asyncio, json, websockets
SEQ=[150,120,90,70,45,40,25,20,60,150]
async def h(ws):
    for d in SEQ:
        await ws.send(json.dumps({"distance": d})); await asyncio.sleep(0.6)
    await asyncio.sleep(5)
async def main():
    async with websockets.serve(h, "127.0.0.1", 81): await asyncio.sleep(40)
asyncio.run(main())
