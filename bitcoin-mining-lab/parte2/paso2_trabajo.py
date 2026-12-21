#!/usr/bin/env python3
"""
PASO 2 — Decodificar un mining.notify y armar el header a mano.

    python3 paso2_trabajo.py --usuario TU_DIRECCION.mac

Muestra: la coinbase y A QUIÉN LE PAGA, el merkle root, los 80 bytes del header,
el target de share y el de la red.
"""

import comun
import stratum_lib as s

a = comun.parser("Paso 2: decodificar un trabajo").parse_args()
host, port = comun.host_port(a.pool)
c = s.ClienteStratum(host, port)
c.conectar()
en1, en2_size = c.suscribir()
if a.sugerir_dificultad:
    try:
        c.llamar("mining.suggest_difficulty", [a.sugerir_dificultad])
    except s.ErrorStratum:
        pass
c.autorizar(a.usuario, a.password)

dif = 1.0
while True:
    metodo, p = c.notificaciones.get(timeout=60)
    if metodo == "mining.set_difficulty":
        dif = float(p[0])
    elif metodo == "mining.notify":
        break
    elif metodo == "_desconectado":
        raise SystemExit("el pool cerró la conexión")
c.cerrar()

job = s.Trabajo.desde_notify(p, en1, en2_size, s.dificultad_a_target(dif))
en2 = job.extranonce2_bytes(0)

print(f"job_id {job.job_id}  (clean_jobs={job.clean_jobs})")
print(f"\n[A] Transacción coinbase = coinb1 | extranonce1 | extranonce2 | coinb2")
print(f"    coinb1       {job.coinb1}")
print(f"    extranonce1  {job.extranonce1}   ← lo asignó el pool a esta conexión")
print(f"    extranonce2  {en2.hex()}   ← lo variamos nosotros ({en2_size} bytes)")
print(f"    coinb2       {job.coinb2}")

mi_dir = comun.direccion_de_usuario(a.usuario)
try:
    mi_script = s.direccion_a_script(mi_dir)
except Exception as e:
    mi_script = None
    print(f"\n    ('{mi_dir}' no es una dirección válida: {e} — no puedo chequear el pago)")
print("\n[B] ¿A quién le paga la coinbase? (outputs)")
outs = s.outputs_coinbase(job.coinbase(en2))
total = sum(v for v, _ in outs) or 1
for v, sc in outs:
    marca = "  ← TU DIRECCIÓN" if sc == mi_script else ""
    print(f"    {v / 1e8:>14.8f} BTC ({v / total:6.2%})  {s.describir_script(sc):<8} {sc.hex()}{marca}")
if mi_script is not None:
    ok, frac, _ = s.verificar_pago(job, mi_script, 0.95)
    print(f"    → {frac:.2%} del valor va a {mi_dir}: {'✅ OK' if ok else '❌ NO MINARÍA ESTO'}")
print("    Nota: el valor de la coinbase (subsidio + comisiones) se cobra tras 100 confirmaciones.")

print(f"\n[C] Merkle root: txid(coinbase) combinado con {len(job.merkle_branch)} hermanos")
h = s.sha256d(job.coinbase(en2))
print(f"    txid coinbase       {s.a_display(h)}")
for i, b in enumerate(job.merkle_branch):
    h = s.sha256d(h + bytes.fromhex(b))
    print(f"    nivel {i + 1}: + hermano → {s.a_display(h)}")

hdr = job.header(en2, 0)
print("\n[D] Header de 80 bytes (nonce = 0)")
for nombre, ini, fin, origen in [
    ("version", 0, 4, f"'{job.version}' invertido"),
    ("prev_block_hash", 4, 36, "prevhash Stratum con cada palabra de 4 bytes invertida"),
    ("merkle_root", 36, 68, "calculado arriba (orden interno)"),
    ("timestamp", 68, 72, f"'{job.ntime}' invertido"),
    ("bits", 72, 76, f"'{job.nbits}' invertido"),
    ("nonce", 76, 80, "lo que vamos a variar"),
]:
    print(f"    {nombre:<16} {hdr[ini:fin].hex():<64}  ({origen})")
print(f"    hash(nonce=0)    {s.a_display(s.sha256d(hdr))}")

print("\n[E] Targets")
print(f"    share (dif {dif:g}) : {job.share_target:064x}  ~{dif * 2**32:,.0f} hashes/share")
print(f"    red   (bits)     : {job.target_red():064x}  dificultad {s.target_a_dificultad(job.target_red()):,.6g}")
print("\nSiguiente: python3 paso3_verificar.py (comprobar todo esto contra bloques reales)")
