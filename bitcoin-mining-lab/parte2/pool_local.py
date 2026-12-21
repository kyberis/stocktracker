#!/usr/bin/env python3
"""
pool_local.py — Un pool Stratum "solo" de juguete, para probar el minero sin internet.

Hace lo mismo que un pool solo real (ckpool solo, public-pool):
  * el usuario es "DIRECCION.nombre_worker" y la coinbase le paga a DIRECCION
    (menos una comisión opcional del pool en un segundo output);
  * manda trabajos (mining.notify) y valida cada share reconstruyendo el bloque
    por su cuenta (árbol de Merkle COMPLETO, sin usar el código del minero);
  * si una share además cumple el target "de red", anuncia un bloque encontrado.

NO toca la red de Bitcoin: los bloques son inventados y no valen nada.

    python3 pool_local.py                          # 127.0.0.1:3333, dif. share 0.0005
    python3 pool_local.py --comision 2             # 2% para el pool (como ckpool solo)
    python3 pool_local.py --estafa                 # paga a OTRA dirección: el minero debe negarse
"""

import argparse
import json
import os
import socketserver
import threading
import time

import stratum_lib as s

DIR_POOL = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4"       # "dirección del pool" (vector BIP173)
DIR_LADRON = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"            # la del génesis, para --estafa
SUBSIDIO_SATS = 312_500_000  # 3.125 BTC: subsidio tras el halving de 2024


def merkle_root_completo(txids: list[bytes]) -> bytes:
    """Árbol de Merkle 'de libro': pares, duplicando el último si el nivel es impar."""
    nivel = txids[:]
    while len(nivel) > 1:
        if len(nivel) % 2:
            nivel.append(nivel[-1])
        nivel = [s.sha256d(nivel[i] + nivel[i + 1]) for i in range(0, len(nivel), 2)]
    return nivel[0]


def rama_merkle(txids_sin_coinbase: list[bytes]) -> list[bytes]:
    """Los hermanos del camino desde la hoja 0 (coinbase, desconocida) hasta la raíz."""
    rama, nivel = [], [None] + txids_sin_coinbase
    while len(nivel) > 1:
        rama.append(nivel[1])
        if len(nivel) % 2:
            nivel.append(nivel[-1])
        nivel = [None] + [s.sha256d(nivel[i] + nivel[i + 1]) for i in range(2, len(nivel), 2)]
    return rama


def varint(n: int) -> bytes:
    return bytes([n]) if n < 0xFD else b"\xfd" + n.to_bytes(2, "little")


class Pool:
    def __init__(self, a):
        self.a = a
        self.dif_share = a.dificultad_share
        self.target_red = s.dificultad_a_target(a.dificultad_red)
        self.altura = 900_000
        self.prev_display = os.urandom(32).hex()
        self.trabajos: dict[str, dict] = {}
        self.vistas: set = set()
        self.clientes: set = set()
        self.lock = threading.Lock()
        self.n_job = 0
        self.stats = {"ok": 0, "mal": 0, "bloques": 0}

    def nuevo_trabajo(self, direccion: str, extranonce1: str) -> dict:
        """Arma una coinbase partida en coinb1/coinb2 que paga a `direccion`."""
        self.n_job += 1
        destino = DIR_LADRON if self.a.estafa else direccion
        comision = int(SUBSIDIO_SATS * self.a.comision / 100)
        outputs = [(SUBSIDIO_SATS - comision, s.direccion_a_script(destino))]
        if comision:
            outputs.append((comision, s.direccion_a_script(DIR_POOL)))
        altura_push = b"\x03" + self.altura.to_bytes(3, "little")  # BIP34: altura en el scriptSig
        etiqueta = b"/pool-local-educativo/"
        en_total = 4 + 4  # extranonce1 + extranonce2
        script_len = len(altura_push) + en_total + len(etiqueta)
        coinb1 = (b"\x01\x00\x00\x00" + b"\x01" + b"\x00" * 32 + b"\xff\xff\xff\xff"
                  + varint(script_len) + altura_push)
        outs = b"".join(v.to_bytes(8, "little") + varint(len(sc)) + sc for v, sc in outputs)
        coinb2 = etiqueta + b"\xff\xff\xff\xff" + varint(len(outputs)) + outs + b"\x00\x00\x00\x00"

        txids = [os.urandom(32) for _ in range(self.a.transacciones)]  # "transacciones" del mempool
        bits = s.target_a_bits(self.target_red)
        job = {
            "id": f"{self.n_job:x}", "coinb1": coinb1, "coinb2": coinb2, "txids": txids,
            "prev_display": self.prev_display, "version": 0x20000000, "ntime": int(time.time()),
            "bits": bits, "extranonce1": extranonce1,
        }
        with self.lock:
            self.trabajos[job["id"]] = job
        return job

    def notify_params(self, job: dict, clean: bool) -> list:
        prev_interno = bytes.fromhex(job["prev_display"])[::-1]
        return [job["id"], s.invertir_palabras32(prev_interno).hex(), job["coinb1"].hex(),
                job["coinb2"].hex(), [h.hex() for h in rama_merkle(job["txids"])],
                f"{job['version']:08x}", f"{job['bits']:08x}", f"{job['ntime']:08x}", clean]

    def validar(self, job: dict, en2_hex: str, ntime_hex: str, nonce_hex: str):
        clave = (job["id"], job["extranonce1"], en2_hex, nonce_hex)
        if clave in self.vistas:
            return [22, "Duplicate share", None], None
        if len(bytes.fromhex(en2_hex)) != 4:
            return [20, "Wrong extranonce2 size", None], None
        coinbase = job["coinb1"] + bytes.fromhex(job["extranonce1"]) + bytes.fromhex(en2_hex) + job["coinb2"]
        raiz = merkle_root_completo([s.sha256d(coinbase)] + job["txids"])
        header = (job["version"].to_bytes(4, "little") + bytes.fromhex(job["prev_display"])[::-1] + raiz
                  + int(ntime_hex, 16).to_bytes(4, "little") + job["bits"].to_bytes(4, "little")
                  + int(nonce_hex, 16).to_bytes(4, "little"))
        h = s.sha256d(header)
        valor = int.from_bytes(h, "little")
        if valor > s.dificultad_a_target(self.dif_share):
            return [23, "Low difficulty share", None], h
        self.vistas.add(clave)
        return None, h


class Handler(socketserver.StreamRequestHandler):
    def setup(self):
        super().setup()
        self.lock_envio = threading.Lock()
        self.extranonce1 = os.urandom(4).hex()
        self.direccion = None
        self.job = None

    def enviar(self, msg):
        with self.lock_envio:
            self.wfile.write(json.dumps(msg).encode() + b"\n")
            self.wfile.flush()

    def mandar_trabajo(self, clean: bool):
        pool: Pool = self.server.pool  # type: ignore[attr-defined]
        self.job = pool.nuevo_trabajo(self.direccion, self.extranonce1)
        self.enviar({"id": None, "method": "mining.notify", "params": pool.notify_params(self.job, clean)})

    def handle(self):
        pool: Pool = self.server.pool  # type: ignore[attr-defined]
        quien = f"{self.client_address[0]}:{self.client_address[1]}"
        print(f"[pool] conexión de {quien}")
        pool.clientes.add(self)
        try:
            for linea in self.rfile:
                msg = json.loads(linea)
                m, p, mid = msg.get("method"), msg.get("params", []), msg.get("id")
                if m == "mining.subscribe":
                    self.enviar({"id": mid, "error": None, "result": [
                        [["mining.set_difficulty", "1"], ["mining.notify", "1"]], self.extranonce1, 4]})
                elif m == "mining.suggest_difficulty":
                    self.enviar({"id": mid, "error": None, "result": True})
                elif m == "mining.authorize":
                    direccion = p[0].split(".")[0]
                    try:
                        s.direccion_a_script(direccion)
                    except Exception as e:
                        print(f"[pool] {quien} usuario inválido {p[0]!r}: {e}")
                        self.enviar({"id": mid, "error": [24, "Invalid address", None], "result": False})
                        continue
                    self.direccion = direccion
                    print(f"[pool] {quien} autorizado, pago a {direccion}")
                    self.enviar({"id": mid, "error": None, "result": True})
                    self.enviar({"id": None, "method": "mining.set_difficulty", "params": [pool.dif_share]})
                    self.mandar_trabajo(clean=True)
                elif m == "mining.submit":
                    job = pool.trabajos.get(p[1])
                    if job is None or job["extranonce1"] != self.extranonce1:
                        self.enviar({"id": mid, "error": [21, "Job not found", None], "result": None})
                        continue
                    err, h = pool.validar(job, p[2], p[3], p[4])
                    if err:
                        pool.stats["mal"] += 1
                        print(f"[pool] ✗ share rechazada de {quien}: {err[1]}")
                        self.enviar({"id": mid, "error": err, "result": None})
                        continue
                    pool.stats["ok"] += 1
                    print(f"[pool] ✓ share {pool.stats['ok']} de {quien}: {s.a_display(h)}")
                    self.enviar({"id": mid, "error": None, "result": True})
                    if int.from_bytes(h, "little") <= pool.target_red:
                        pool.stats["bloques"] += 1
                        print(f"[pool] 🎉 ¡BLOQUE {pool.altura} ENCONTRADO! (de juguete) paga a "
                              f"{DIR_LADRON if pool.a.estafa else self.direccion}")
                        pool.altura += 1
                        pool.prev_display = s.a_display(h)
                        for c in list(pool.clientes):
                            if c.direccion:
                                c.mandar_trabajo(clean=True)
                else:
                    self.enviar({"id": mid, "error": [20, f"método desconocido {m}", None], "result": None})
        except (ConnectionError, json.JSONDecodeError, ValueError):
            pass
        finally:
            pool.clientes.discard(self)
            print(f"[pool] desconexión de {quien}")


class Servidor(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    ap = argparse.ArgumentParser(description="Pool Stratum solo de juguete")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=3333)
    ap.add_argument("--dificultad-share", type=float, default=0.0005,
                    help="dif. de share (0.0005 ≈ 2,1 M hashes por share)")
    ap.add_argument("--dificultad-red", type=float, default=0.05,
                    help="dif. del 'bloque' de juguete (0.05 ≈ 215 M hashes por bloque)")
    ap.add_argument("--transacciones", type=int, default=7, help="txs inventadas por bloque")
    ap.add_argument("--intervalo", type=float, default=30, help="segundos entre trabajos nuevos")
    ap.add_argument("--comision", type=float, default=0, help="%% de la coinbase para el pool")
    ap.add_argument("--estafa", action="store_true", help="pagar a otra dirección (para probar al minero)")
    a = ap.parse_args()

    srv = Servidor((a.host, a.port), Handler)
    srv.pool = Pool(a)  # type: ignore[attr-defined]
    print(f"[pool] escuchando en {a.host}:{a.port} · dif. share {a.dificultad_share} · "
          f"dif. red {a.dificultad_red} · comisión {a.comision}%" + (" · ⚠️ MODO ESTAFA" if a.estafa else ""))

    def refrescar():
        while True:
            time.sleep(a.intervalo)
            for c in list(srv.pool.clientes):  # type: ignore[attr-defined]
                if c.direccion:
                    c.mandar_trabajo(clean=False)

    threading.Thread(target=refrescar, daemon=True).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print(f"\n[pool] fin · {srv.pool.stats}")  # type: ignore[attr-defined]


if __name__ == "__main__":
    main()
