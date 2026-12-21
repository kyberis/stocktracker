#!/usr/bin/env python3
"""
PASO 1 — Hablar con un pool: ver el protocolo Stratum crudo.

    python3 paso1_conectar.py --usuario TU_DIRECCION.mac --pool 127.0.0.1:3333

Muestra cada mensaje JSON que va (→) y viene (←) durante unos segundos.
"""

import time

import comun
import stratum_lib as s

ap = comun.parser("Paso 1: conectar y ver Stratum crudo")
ap.add_argument("--segundos", type=float, default=10)
a = ap.parse_args()

host, port = comun.host_port(a.pool)
print(f"Conectando a {host}:{port} por TCP…")
c = s.ClienteStratum(host, port, mostrar_crudo=True)
c.conectar()

print("\n1) mining.subscribe — 'quiero trabajo'. El pool responde con extranonce1 (bytes")
print("   únicos de esta conexión) y cuántos bytes de extranonce2 podemos variar nosotros.")
en1, en2_size = c.suscribir()
print(f"   → extranonce1 = {en1}, extranonce2_size = {en2_size}")

if a.sugerir_dificultad:
    print(f"\n1b) mining.suggest_difficulty — pedimos shares de dificultad {a.sugerir_dificultad}")
    try:
        c.llamar("mining.suggest_difficulty", [a.sugerir_dificultad])
    except s.ErrorStratum as e:
        print(f"   (el pool no lo soporta: {e})")

print("\n2) mining.authorize — 'soy este usuario'. En un pool solo el usuario ES tu dirección.")
print(f"   → autorizado: {c.autorizar(a.usuario, a.password)}")

print(f"\n3) Escuchando notificaciones {a.segundos:.0f} s (mining.set_difficulty, mining.notify)…\n")
fin = time.time() + a.segundos
while time.time() < fin:
    try:
        metodo, params = c.notificaciones.get(timeout=fin - time.time())
    except Exception:
        break
    if metodo == "mining.set_difficulty":
        print(f"   ⇒ dificultad de share = {params[0]}: cada share cuesta ~{params[0] * 2**32:,.0f} hashes")
    elif metodo == "mining.notify":
        print(f"   ⇒ trabajo nuevo job_id={params[0]} con {len(params[4])} hermanos de Merkle "
              f"(clean_jobs={params[8]})")
    elif metodo == "_desconectado":
        print("   ⇒ el pool cerró la conexión")
        break
c.cerrar()
print("\nSiguiente: python3 paso2_trabajo.py (decodificar ese trabajo)")
